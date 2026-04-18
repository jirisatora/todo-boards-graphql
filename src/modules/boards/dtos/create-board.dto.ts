import { Field, InputType } from "@nestjs/graphql";
import { Transform } from "class-transformer";
import { IsNotEmpty, MaxLength } from "class-validator";
import { i18nValidationMessage } from "nestjs-i18n";

@InputType()
export class CreateBoardDto {
    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @MaxLength(255, { message: i18nValidationMessage("boards.error.boardNameTooLong", { maxLength: 255 }) })
    @IsNotEmpty({ message: "boards.error.boardNameEmpty" })
    @Field(() => String)
    name: string;
}
