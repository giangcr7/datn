import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { AdminUsersService } from './admin-users.service';
import {
  CreateAdminUserDto,
  ResetUserPasswordDto,
  UpdateInstitutionDto,
  UpdateUserPermissionDto,
  UpdateUserStatusDto,
} from './admin-users.dto';
import { LoginDto } from '../common/dto/login.dto';
import { ChangePasswordDto } from '../common/dto/change-password.dto';
import { RefreshTokenDto } from '../common/dto/refresh-token.dto';
import { RegisterDto } from '../common/dto/register.dto';
import { SendOtpDto } from '../common/dto/send-otp.dto';
import { JwtAuthGuard } from './jwt.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { AllowPasswordChange } from './decorators/allow-password-change.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly adminUsersService: AdminUsersService,
  ) {}

  @Post('login')
  @Throttle({ short: { ttl: 60000, limit: 5 } })
  login(@Body() body: LoginDto, @Req() req: Request) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.login(
      body.email,
      body.password,
      body.role,
      ip,
      userAgent,
    );
  }

  @Post('refresh')
  @Throttle({ short: { ttl: 60000, limit: 10 } })
  refresh(@Body() body: RefreshTokenDto, @Req() req: Request) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.refreshAccessToken(
      body.refreshToken,
      ip,
      userAgent,
    );
  }

  @Post('logout')
  logout(@Body() body: RefreshTokenDto) {
    return this.authService.logout(body.refreshToken);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  listSessions(@Req() req: any) {
    return this.authService.listSessions(req.user);
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  revokeSession(@Param('id') id: string, @Req() req: any) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.authService.revokeSession(req.user, id, ip);
  }

  @Post('logout-all')
  @AllowPasswordChange()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  logoutAll(@Req() req: any) {
    return this.authService.logoutAllDevices(req.user.id);
  }

  @Post('change-password/:id')
  @AllowPasswordChange()
  @UseGuards(JwtAuthGuard)
  @Throttle({ short: { ttl: 60000, limit: 3 } })
  changePassword(
    @Param('id') id: string,
    @Body() body: ChangePasswordDto,
    @Req() req: Request,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    if ((req as any).user.id !== id)
      throw new ForbiddenException('Chỉ được đổi mật khẩu của chính mình');
    return this.authService.changePassword(
      id,
      body.oldPassword,
      body.newPassword,
      ip,
      (req as any).user.institutionId,
    );
  }

  @Post('send-otp')
  @Throttle({ short: { ttl: 60000, limit: 3 } })
  sendOtp(@Body() body: SendOtpDto) {
    return this.authService.sendOtp(body.mssv, body.email);
  }

  @Post('register')
  @Throttle({ short: { ttl: 60000, limit: 5 } })
  register(@Body() body: RegisterDto, @Req() req: Request) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.authService.registerStudent(
      body.mssv,
      body.email,
      body.password,
      body.otp,
      ip,
    );
  }

  @Post('forgot-password/send-otp')
  @Throttle({ short: { ttl: 60000, limit: 3 } })
  sendForgotPasswordOtp(@Body() body: { email: string }) {
    return this.authService.sendForgotPasswordOtp(body.email);
  }

  @Post('forgot-password/reset')
  @Throttle({ short: { ttl: 60000, limit: 5 } })
  resetPasswordWithOtp(
    @Body() body: { email: string; otp: string; newPassword: string },
    @Req() req: Request,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.authService.resetPasswordWithOtp(
      body.email,
      body.otp,
      body.newPassword,
      ip,
    );
  }

  @Get('me')
  @AllowPasswordChange()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getProfile(@Req() req: any) {
    return this.authService.getProfile(req.user.id);
  }

  @Get('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  listUsers(@Req() req: any) {
    return this.adminUsersService.listUsers(req.user);
  }

  @Post('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 20 } })
  @ApiBearerAuth()
  createUser(@Body() body: CreateAdminUserDto, @Req() req: any) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.createUser(body, req.user, ip);
  }

  @Patch('users/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 30 } })
  @ApiBearerAuth()
  updateUserStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateUserStatusDto,
    @Req() req: any,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.updateUserStatus(id, body, req.user, ip);
  }

  @Patch('users/:id/permission')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 20 } })
  @ApiBearerAuth()
  updateUserPermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateUserPermissionDto,
    @Req() req: any,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.updateUserPermission(id, body, req.user, ip);
  }

  @Post('users/:id/reset-password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 15 } })
  @ApiBearerAuth()
  resetUserPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResetUserPasswordDto,
    @Req() req: any,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.resetUserPassword(id, body, req.user, ip);
  }

  @Post('users/:id/force-logout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 20 } })
  @ApiBearerAuth()
  forceLogoutUser(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.forceLogoutUser(id, req.user, ip);
  }

  @Get('users/:id/sessions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  listUserSessions(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.adminUsersService.listUserSessions(id, req.user);
  }

  @Delete('users/:id/sessions/:sessionId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 30 } })
  @ApiBearerAuth()
  revokeUserSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Req() req: any,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.revokeUserSession(
      id,
      sessionId,
      req.user,
      ip,
    );
  }

  @Get('admin/institution')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  getInstitutionInfo(@Req() req: any) {
    return this.adminUsersService.getInstitutionInfo(req.user);
  }

  @Patch('admin/institution')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Throttle({ medium: { ttl: 60000, limit: 10 } })
  @ApiBearerAuth()
  updateInstitutionInfo(
    @Body() body: UpdateInstitutionDto,
    @Req() req: any,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string);
    return this.adminUsersService.updateInstitutionInfo(body, req.user, ip);
  }
}
