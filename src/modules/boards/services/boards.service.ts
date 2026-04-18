import { EntityManager, EntityRepository } from '@mikro-orm/postgresql';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { HashIdUtil } from 'src/common/utils/hash-id.util';
import { User } from 'src/modules/user/entities/user.entity';
import type { CreateBoardResultDto } from '../dtos/create-board-result.dto';
import type { GetBoardsResultDto } from '../dtos/get-boards-result.dto';
import type { GetTodosResultDto } from '../dtos/get-todos-result.dto';
import type { CreateTodoResultDto } from '../dtos/create-todo-result.dto';
import type { UpdateTodoDto } from '../dtos/update-todo.dto';
import { Board } from '../entities/board.entity';
import { Tag } from '../entities/tag.entity';
import { Todo } from '../entities/todo.entity';

@Injectable()
export class BoardsService {
    constructor(
        private readonly i18n: I18nService,
        private readonly em: EntityManager,
        @InjectRepository(Board) private readonly boardRepository: EntityRepository<Board>,
        @InjectRepository(Todo) private readonly todoRepository: EntityRepository<Todo>,
        @InjectRepository(Tag) private readonly tagRepository: EntityRepository<Tag>,
        @InjectRepository(User) private readonly userRepository: EntityRepository<User>,
    ) {}

    public async createBoard(userId: string, name: string): Promise<CreateBoardResultDto> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            throw new ForbiddenException();
        }

        const user = await this.userRepository.findOne({ id: decodedUserId });
        if (!user) {
            throw new ForbiddenException();
        }

        const board = this.boardRepository.create({ name, owner: user });
        await this.em.persist(board).flush();

        return {
            boardId: HashIdUtil.encode(board.id),
        };
    }

    public async getAllBoards(
        userId: string,
        page = 1,
        limit = 20,
        search?: string
    ): Promise<GetBoardsResultDto> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            return {
                boards: [],
                page: 1,
                pageCount: 1,
            };
        }

        const where: any = { owner: decodedUserId };
        if (search) {
            where.name = { $ilike: `%${search}%` };
        }

        const [boards, total] = await this.boardRepository.findAndCount(where, {
            orderBy: { id: 'desc' },
            limit,
            offset: (page - 1) * limit,
        });

        const pageCount = Math.ceil(total / limit) || 1;

        return {
            boards: boards.map(board => ({
                id: HashIdUtil.encode(board.id),
                name: board.name,
            })),
            page,
            pageCount,
        };
    }

    public async renameBoard(userId: string, boardId: string, name: string): Promise<void> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const decodedBoardId = HashIdUtil.decode(boardId);
        if (decodedBoardId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const board = await this.boardRepository.findOne({ id: decodedBoardId, owner: decodedUserId });
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        board.name = name;
        await this.em.persist(board).flush();
    }

    public async deleteBoard(userId: string, boardId: string): Promise<void> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const decodedBoardId = HashIdUtil.decode(boardId);
        if (decodedBoardId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const board = await this.boardRepository.findOne({ id: decodedBoardId, owner: decodedUserId });
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        await this.em.transactional(async em => {
            await em.getRepository(Todo).nativeDelete({ board: board.id });
            await em.remove(board).flush();
        });
    }

    public async getAllTodos(
        userId: string,
        boardId: string,
        page = 1,
        limit = 20,
        search?: string
    ): Promise<GetTodosResultDto> {
        const board = await this.getBoardForUser(userId, boardId);
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const where: any = { board: board.id };
        if (search) {
            where.name = { $ilike: `%${search}%` };
        }

        const [todos, total] = await this.todoRepository.findAndCount(where, {
            orderBy: { id: 'desc' },
            limit,
            offset: (page - 1) * limit,
            populate: ['tags'],
        });

        const pageCount = Math.ceil(total / limit) || 1;

        return {
            todos: todos.map(todo => ({
                id: HashIdUtil.encode(todo.id),
                name: todo.name,
                description: todo.description,
                done: todo.done,
                tags: todo.tags.getItems().map(tag => ({
                    id: HashIdUtil.encode(tag.id),
                    name: tag.name,
                })),
            })),
            page,
            pageCount,
        };
    }

    public async createTodo(
        userId: string,
        boardId: string,
        name: string,
        description?: string,
        tagNames?: string[]
    ): Promise<CreateTodoResultDto> {
        const board = await this.getBoardForUser(userId, boardId);
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const tags = await this.resolveTagsForBoard(board, tagNames);

        const todo = this.todoRepository.create({
            name: name,
            description: description || "",
            board,
            done: false
        });

        if (tags.length > 0) {
            todo.tags.add(tags);
        }

        await this.em.persist(todo).flush();

        return {
            todoId: HashIdUtil.encode(todo.id),
        };
    }

    public async updateTodo(userId: string, boardId: string, todoId: string, data: UpdateTodoDto): Promise<void> {
        const board = await this.getBoardForUser(userId, boardId);
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const decodedTodoId = HashIdUtil.decode(todoId);
        if (decodedTodoId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.todoNotFound'));
        }

        if (data.name === undefined && data.description === undefined && data.done === undefined && data.tags === undefined) {
            throw new BadRequestException(this.i18n.t('boards.error.todoUpdateEmpty'));
        }

        const todo = await this.todoRepository.findOne({ id: decodedTodoId, board: board.id });
        if (!todo) {
            throw new NotFoundException(this.i18n.t('boards.error.todoNotFound'));
        }

        if (data.name !== undefined) {
            todo.name = data.name;
        }

        if (data.description !== undefined) {
            todo.description = data.description;
        }

        if (data.done !== undefined) {
            todo.done = data.done;
        }

        if (data.tags !== undefined) {
            const tags = await this.resolveTagsForBoard(board, data.tags);
            todo.tags.set(tags);
        }

        await this.em.persist(todo).flush();
    }

    public async deleteTodo(userId: string, boardId: string, todoId: string): Promise<void> {
        const board = await this.getBoardForUser(userId, boardId);
        if (!board) {
            throw new NotFoundException(this.i18n.t('boards.error.boardNotFound'));
        }

        const decodedTodoId = HashIdUtil.decode(todoId);
        if (decodedTodoId === null) {
            throw new NotFoundException(this.i18n.t('boards.error.todoNotFound'));
        }

        const todo = await this.todoRepository.findOne({ id: decodedTodoId, board: board.id });
        if (!todo) {
            throw new NotFoundException(this.i18n.t('boards.error.todoNotFound'));
        }

        await this.em.remove(todo).flush();
    }

    private async getBoardForUser(userId: string, boardId: string): Promise<Board | null> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            return null;
        }

        const decodedBoardId = HashIdUtil.decode(boardId);
        if (decodedBoardId === null) {
            return null;
        }

        return this.boardRepository.findOne({ id: decodedBoardId, owner: decodedUserId });
    }

    private normalizeTagNames(tagNames?: string[]): string[] {
        if (!Array.isArray(tagNames)) {
            return [];
        }

        const uniqueNames = new Map<string, string>();

        for (const tagName of tagNames) {
            const normalizedTagName = tagName.trim();
            if (normalizedTagName.length === 0) {
                continue;
            }

            const lowerName = normalizedTagName.toLowerCase();
            if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, normalizedTagName);
            }
        }

        return Array.from(uniqueNames.values());
    }

    private async resolveTagsForBoard(board: Board, tagNames?: string[]): Promise<Tag[]> {
        const normalizedNames = this.normalizeTagNames(tagNames);
        if (normalizedNames.length === 0) {
            return [];
        }

        const existingTags = await this.tagRepository.find({
            board: board.id,
            name: { $in: normalizedNames },
        });

        const tagsByName = new Map<string, Tag>();
        for (const tag of existingTags) {
            tagsByName.set(tag.name.toLowerCase(), tag);
        }

        const resultTags: Tag[] = [];
        for (const tagName of normalizedNames) {
            const lowerName = tagName.toLowerCase();
            const existingTag = tagsByName.get(lowerName);
            if (existingTag) {
                resultTags.push(existingTag);
                continue;
            }

            const newTag = this.tagRepository.create({
                name: tagName,
                board,
            });
            this.em.persist(newTag);
            tagsByName.set(lowerName, newTag);
            resultTags.push(newTag);
        }

        return resultTags;
    }
}
