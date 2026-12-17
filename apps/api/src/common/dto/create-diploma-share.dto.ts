import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateDiplomaShareDto {
  @IsUUID('4', { message: 'Mã văn bằng không hợp lệ' })
  diplomaId: string;

  @IsOptional()
  @IsEmail({}, { message: 'Email người nhận không hợp lệ' })
  recipientEmail?: string;

  @IsOptional()
  @IsArray({ message: 'Danh sách email người nhận không hợp lệ' })
  @ArrayMaxSize(20, { message: 'Chỉ được chia sẻ tối đa 20 email mỗi lần' })
  @IsEmail({}, { each: true, message: 'Có địa chỉ email không đúng định dạng' })
  recipientEmails?: string[];

  @IsInt({ message: 'Thời hạn chia sẻ không hợp lệ' })
  @Min(1)
  @Max(720)
  expiresInHours = 72;
}
