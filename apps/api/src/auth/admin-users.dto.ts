import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsSafePassword } from './password-policy';

export class CreateAdminUserDto {
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(2, { message: 'Họ tên phải có ít nhất 2 ký tự' })
  @MaxLength(255)
  displayName!: string;

  @IsString()
  @IsSafePassword()
  password!: string;

  @IsIn(['ADMIN', 'UNIVERSITY'], {
    message: 'Vai trò chỉ hỗ trợ ADMIN hoặc UNIVERSITY',
  })
  role!: 'ADMIN' | 'UNIVERSITY';

  @IsOptional()
  @IsUUID('4', { message: 'Mã cơ sở không hợp lệ' })
  campusId?: string;

  @IsOptional()
  @IsBoolean()
  canApproveDiplomas?: boolean;
}

export class UpdateUserStatusDto {
  @IsBoolean({ message: 'Trạng thái kích hoạt phải là kiểu boolean' })
  active!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateUserPermissionDto {
  @IsBoolean({ message: 'Quyền duyệt văn bằng phải là kiểu boolean' })
  canApproveDiplomas!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ResetUserPasswordDto {
  @IsString()
  @IsSafePassword()
  newPassword!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateInstitutionDto {
  @IsString()
  @MinLength(2, { message: 'Tên đơn vị phải có ít nhất 2 ký tự' })
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  nameEn?: string;
}
