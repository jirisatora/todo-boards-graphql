import { Field, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class UserDto {
    @Field(() => String)
    id: string;

    @Field(() => String)
    userName: string;

    @Field(() => Boolean)
    emailVerified: boolean;
}