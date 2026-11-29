import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterPushTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  token!: string;

  @IsOptional()
  @IsString()
  @IsIn(['WEB', 'ANDROID', 'IOS'])
  platform?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  userAgent?: string;
}

export class RemovePushTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  token!: string;
}
