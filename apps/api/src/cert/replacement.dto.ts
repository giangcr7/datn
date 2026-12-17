import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DegreeType } from '../generated/prisma/client';
import { CorrectionActionDto } from './correction.dto';

export class ReplacementQueryDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsIn(['DRAFT', 'REQUESTED', 'REJECTED', 'APPROVED'])
  stage: 'DRAFT' | 'REQUESTED' | 'REJECTED' | 'APPROVED' = 'DRAFT';
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  search?: string;
}

export class CreateReplacementDto extends CorrectionActionDto {
  @IsString() @IsNotEmpty() @MaxLength(2000) basis!: string;
  @IsString() @IsNotEmpty() @MaxLength(120) soHieu!: string;
  @IsString() @IsNotEmpty() @MaxLength(180) soVaoSo!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  issueDate!: string;

  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(255) fullName?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dob?: string;
  @IsOptional() @IsUUID() programId?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2200)
  namTotNghiep?: number;
  @IsOptional() @IsString() @IsNotEmpty() grade?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(10) gpa?: number | null;
  @IsOptional() @IsEnum(DegreeType) degreeType?: DegreeType;
  @IsOptional() @IsString() @MaxLength(100) className?: string | null;
  @IsOptional() @IsString() @MaxLength(255) fullNameLatin?: string | null;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(255) majorNameEn?: string;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) issuePlace?: string;
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  diplomaSignerName?: string;
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  diplomaSignerTitle?: string;
  @IsOptional() @IsBoolean() submitImmediately?: boolean;
  @IsOptional() @IsBoolean() issueImmediately?: boolean;
}
