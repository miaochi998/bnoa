import { ApiProperty } from '@nestjs/swagger';
import {
    IsEmail,
    IsString,
    IsOptional,
    MinLength,
    MaxLength,
    Matches,
    ValidateIf,
    IsNumber,
    Min,
    Max,
} from 'class-validator';

export class UpdateProfileDto {
    @ApiProperty({ description: '显示名称', required: false })
    @IsOptional()
    @IsString()
    @MinLength(2, { message: '姓名至少2个字符' })
    @MaxLength(50, { message: '姓名最多50个字符' })
    name?: string;

    @ApiProperty({ description: '邮箱', required: false })
    @IsOptional()
    @IsEmail({}, { message: '邮箱格式不正确' })
    email?: string;

    @ApiProperty({ description: '手机号', required: false })
    @IsOptional()
    @IsString()
    @ValidateIf((o) => o.phone !== '')
    @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
    phone?: string;

    @ApiProperty({ description: '个人简介', required: false })
    @IsOptional()
    @IsString()
    @MaxLength(200, { message: '个人简介最多200个字符' })
    description?: string;

    @ApiProperty({
        description: '个人默认税费率（小数 0~1，如 0.13 表示 13%），用于定价计算自动填充',
        required: false,
    })
    @IsOptional()
    @IsNumber({}, { message: '默认税费率必须是数字' })
    @Min(0, { message: '默认税费率不能小于0' })
    @Max(1, { message: '默认税费率不能大于1' })
    defaultTaxRate?: number;
}
