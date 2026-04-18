import { Field, InputType, Int } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import { IsInt, Min, Max, IsOptional, IsString } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

@InputType()
export class PaginationQueryDto {
  @Field(() => Int, { nullable: true, defaultValue: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsOptional()
  @Min(1, { message: 'boards.error.pageMustBeAtLeastOne' })
  @IsInt({ message: 'boards.error.pageMustBeNumber' })
  page?: number = 1;

  @Field(() => Int, { nullable: true, defaultValue: 20 })
  @IsOptional()
  @Max(100, { message: i18nValidationMessage('boards.error.limitTooLarge', { maxLimit: 100 }) })
  @Min(1, { message: 'boards.error.limitMustBeAtLeastOne' })
  @IsInt({ message: 'boards.error.limitMustBeNumber' })
  @Type(() => Number)
  @IsOptional()
  @Max(100, { message: i18nValidationMessage('boards.error.limitTooLarge', { maxLimit: 100 }) })
  @Min(1, { message: 'boards.error.limitMustBeAtLeastOne' })
  @IsInt({ message: 'boards.error.limitMustBeNumber' })
  limit?: number = 20;

  @IsOptional()
  @IsString({ message: 'boards.error.searchMustBeString' })
  @Field(() => String, { nullable: true })
  search?: string;
}
