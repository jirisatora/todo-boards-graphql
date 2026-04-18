import { Field, InputType } from "@nestjs/graphql";
import { IsEmail, IsNotEmpty } from "class-validator";

@InputType()
export class LoginDto {
    @IsNotEmpty({ message: "auth.error.emailEmpty" })
    @IsEmail({}, { message: "auth.error.emailInvalid" })
    @Field(() => String)
    email: string;

    @IsNotEmpty({ message: "auth.error.passwordEmpty" })
    @Field(() => String)
    password: string;
};
