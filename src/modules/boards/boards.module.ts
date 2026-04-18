import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { User } from '../user/entities/user.entity';
import { Board } from './entities/board.entity';
import { Tag } from './entities/tag.entity';
import { Todo } from './entities/todo.entity';
import { BoardsResolver } from './resolvers/boards.resolver';
import { BoardsService } from './services/boards.service';

@Module({
    imports: [MikroOrmModule.forFeature([Board, Todo, Tag, User])],
    providers: [BoardsResolver, BoardsService]
})
export class BoardsModule {}