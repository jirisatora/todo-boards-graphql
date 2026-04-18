import { Field, InputType } from "@nestjs/graphql";
import { IsEmail, IsNotEmpty, Matches, MaxLength, MinLength } from "class-validator";
import { i18nValidationMessage } from "nestjs-i18n";

@InputType()
export class RegisterDto {
    @IsNotEmpty({ message: "auth.error.userNameEmpty" })
    @MinLength(2, { message: i18nValidationMessage("auth.error.userNameOutOfRange", {minLength: 2, maxLength: 30 }) })
    @MaxLength(30, { message: i18nValidationMessage("auth.error.userNameOutOfRange", {minLength: 2, maxLength: 30 }) })
    @Matches(/^\S+$/, { message: "auth.error.userNameHasSpaces" })
    @Matches(/^[A-Za-z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]+$/, {
        message: "auth.error.userNameCanContainOnlyLettersAndNumbers"
    })
    @Field(() => String)
    userName: string;

    @IsNotEmpty({ message: "auth.error.emailEmpty" })
    @IsEmail({}, { message: "auth.error.emailInvalid" })
    @MaxLength(255, { message: i18nValidationMessage("auth.error.emailTooLong", {maxLength: 255 }) })
    @Field(() => String)
    email: string;

    @MaxLength(200, { message: i18nValidationMessage("auth.error.passwordMaxLength", {maxLength: 200 }) })
    @Matches(/\d/, { message: "auth.error.passwordMustContainNumber" })
    @Matches(/[a-z]/, { message: "auth.error.passwordMustContainLowercase" })
    @Matches(/[A-Z]/, { message: "auth.error.passwordMustContainUppercase" })
    @Matches(/[^A-Za-z0-9]/, { message: "auth.error.passwordMustContainNonAlphanumeric" })
    @MinLength(8, { message: i18nValidationMessage("auth.error.passwordMinLength", {minLength: 8 }) })
    @IsNotEmpty({ message: "auth.error.passwordEmpty" })
    @Field(() => String)
    password: string;
}