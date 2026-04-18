import { Field, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class LoginResultDto {
    @Field(() => String)
    accessToken: string;

    @Field(() => String)
    refreshToken: string;
};
