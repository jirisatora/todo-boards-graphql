import { Field, Int, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class TodoTagItemDto {
    @Field(() => String)
    id: string;

    @Field(() => String)
    name: string;
}

@ObjectType()
export class TodoItemDto {
    @Field(() => String)
    id: string;

    @Field(() => String)
    name: string;

    @Field(() => String)
    description: string;

    @Field(() => Boolean)
    done: boolean;

    @Field(() => [TodoTagItemDto])
    tags: TodoTagItemDto[];
}

@ObjectType()
export class GetTodosResultDto {
    @Field(() => [TodoItemDto])
    todos: TodoItemDto[];

    @Field(() => Int)
    page: number;

    @Field(() => Int)
    pageCount: number;
}