import { Field, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class CreateTodoResultDto {
    @Field(() => String)
    todoId: string;
}