import { Field, Int, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class BoardItemDto {
    @Field(() => String)
    id: string;

    @Field(() => String)
    name: string;
}

@ObjectType()
export class GetBoardsResultDto {
    @Field(() => [BoardItemDto])
    boards: BoardItemDto[];

    @Field(() => Int)
    page: number;

    @Field(() => Int)
    pageCount: number;
}
