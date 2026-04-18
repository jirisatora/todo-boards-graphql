import { Field, InputType } from "@nestjs/graphql";
import { Transform } from "class-transformer";
import { IsArray, IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";
import { i18nValidationMessage } from "nestjs-i18n";

@InputType()
export class UpdateTodoDto {
    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @IsOptional()
    @MaxLength(255, { message: i18nValidationMessage("boards.error.todoNameTooLong", { maxLength: 255 }) })
    @Field(() => String, { nullable: true })
    name?: string;

    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @IsOptional()
    @IsString({ message: "boards.error.todoDescriptionInvalid" })
    @Field(() => String, { nullable: true })
    description?: string;

    @IsOptional()
    @IsBoolean({ message: "boards.error.todoDoneInvalid" })
    @Field(() => Boolean, { nullable: true })
    done?: boolean;

    @Transform(({ value }) => {
        if (!Array.isArray(value)) {
            return value;
        }

        return value.map(item => (typeof item === "string" ? item.trim() : item));
    })
    @IsOptional()
    @IsArray({ message: "boards.error.tagsInvalid" })
    @IsString({ each: true, message: "boards.error.tagsInvalid" })
    @MaxLength(64, {
        each: true,
        message: i18nValidationMessage("boards.error.tagNameTooLong", { maxLength: 64 }),
    })
    @Field(() => [String], { nullable: true })
    tags?: string[];
}