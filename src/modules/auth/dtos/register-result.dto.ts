import { Field, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class RegisterResultDto {
    @Field(() => String)
    userId: string;
}