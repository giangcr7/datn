import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthActor } from '../auth/auth-actor';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ProgramAliasDto } from '../common/dto/registry-import.dto';
import { RegistryImportService } from '../imports/registry-import.service';
import { CatalogService } from './catalog.service';
import { SaveDiplomaTypeDto, SaveProgramDto } from './catalog.dto';

@ApiTags('catalog')
@Controller('catalog')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class CatalogController {
  constructor(
    private readonly service: CatalogService,
    private readonly imports: RegistryImportService,
  ) {}

  @Get('programs')
  @Roles('admin', 'university')
  list(@Req() req: { user: AuthActor }) {
    return this.service.list(req.user);
  }

  @Get('diploma-types/active')
  @Roles('admin', 'university')
  activeDiplomaTypes(@Req() req: { user: AuthActor }) {
    return this.service.listActiveDiplomaTypes(req.user);
  }

  @Get('diploma-types')
  @Roles('admin', 'university')
  diplomaTypes(@Req() req: { user: AuthActor }) {
    return this.service.listDiplomaTypes(req.user);
  }

  @Post('diploma-types')
  @Roles('admin', 'university')
  createDiplomaType(
    @Body() body: SaveDiplomaTypeDto,
    @Req() req: { user: AuthActor },
  ) {
    return this.service.saveDiplomaType(body, req.user);
  }

  @Patch('diploma-types/:id')
  @Roles('admin', 'university')
  updateDiplomaType(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SaveDiplomaTypeDto,
    @Req() req: { user: AuthActor },
  ) {
    return this.service.saveDiplomaType(body, req.user, id);
  }

  @Post('programs')
  @Roles('admin', 'university')
  create(@Body() body: SaveProgramDto, @Req() req: { user: AuthActor }) {
    return this.service.save(body, req.user);
  }

  @Patch('programs/:id')
  @Roles('admin', 'university')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SaveProgramDto,
    @Req() req: { user: AuthActor },
  ) {
    return this.service.save(body, req.user, id);
  }

  @Post('program-aliases')
  @Roles('university')
  alias(@Body() body: ProgramAliasDto, @Req() req: { user: AuthActor }) {
    return this.imports.addProgramAlias(
      body.programId,
      body.originalName,
      body.note,
      req.user,
    );
  }
}
