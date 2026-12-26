import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    IsString,
    IsOptional,
    IsEnum,
    IsUUID,
    IsInt,
    Min,
    MaxLength,
    Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ShopStatus } from '@prisma/client';

export class CreateShopDto {
    @ApiProperty({ description: '店铺名称' })
    @IsString()
    @MaxLength(100)
    name: string;

    @ApiProperty({ description: '所属平台ID' })
    @IsUUID()
    platformId: string;

    @ApiPropertyOptional({
        description: '店铺ID（平台侧店铺ID，仅允许字母和数字，大小写均可）',
        example: '12345678 或 A1B2C3',
    })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    @Matches(/^[A-Za-z0-9]*$/, {
        message: '店铺ID只能包含字母和数字',
    })
    platformShopId?: string;

    @ApiPropertyOptional({ description: '店铺状态', enum: ShopStatus })
    @IsOptional()
    @IsEnum(ShopStatus)
    status?: ShopStatus;

    @ApiProperty({ description: '负责人ID' })
    @IsUUID()
    managerId: string;

    @ApiPropertyOptional({ description: '备注' })
    @IsOptional()
    @IsString()
    remark?: string;
}

export class UpdateShopDto {
    @ApiPropertyOptional({ description: '店铺名称' })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    name?: string;

    @ApiPropertyOptional({ description: '所属平台ID' })
    @IsOptional()
    @IsUUID()
    platformId?: string;

    @ApiPropertyOptional({
        description: '店铺ID（平台侧店铺ID，仅允许字母和数字，大小写均可）',
    })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    @Matches(/^[A-Za-z0-9]*$/, {
        message: '店铺ID只能包含字母和数字',
    })
    platformShopId?: string;

    @ApiPropertyOptional({ description: '店铺状态', enum: ShopStatus })
    @IsOptional()
    @IsEnum(ShopStatus)
    status?: ShopStatus;

    @ApiPropertyOptional({ description: '负责人ID' })
    @IsOptional()
    @IsUUID()
    managerId?: string;

    @ApiPropertyOptional({ description: '备注' })
    @IsOptional()
    @IsString()
    remark?: string;
}

export class QueryShopDto {
    @ApiPropertyOptional({ description: '搜索关键词（店铺名称）' })
    @IsOptional()
    @IsString()
    keyword?: string;

    @ApiPropertyOptional({ description: '平台ID筛选' })
    @IsOptional()
    @IsUUID()
    platformId?: string;

    @ApiPropertyOptional({ description: '负责人ID筛选' })
    @IsOptional()
    @IsUUID()
    managerId?: string;

    @ApiPropertyOptional({ description: '店铺状态', enum: ShopStatus })
    @IsOptional()
    @IsEnum(ShopStatus)
    status?: ShopStatus;

    @ApiPropertyOptional({ description: '页码', default: 1 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @ApiPropertyOptional({
        description: '每页条数',
        default: 10,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    pageSize?: number;
}
