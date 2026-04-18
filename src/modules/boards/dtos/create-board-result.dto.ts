import { Field, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class CreateBoardResultDto {
    @Field(() => String)
    boardId: string;
}
