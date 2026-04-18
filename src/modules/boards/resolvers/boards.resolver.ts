import { UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { I18nService } from 'nestjs-i18n';
import { JwtAuthGuard } from 'src/modules/auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from 'src/modules/auth/types/authenticated-user.type';
import { CreateBoardDto } from '../dtos/create-board.dto';
import { CreateBoardResultDto } from '../dtos/create-board-result.dto';
import { RenameBoardDto } from '../dtos/rename-board.dto';
import { GetBoardsResultDto } from '../dtos/get-boards-result.dto';
import { GetTodosResultDto } from '../dtos/get-todos-result.dto';
import { CreateTodoDto } from '../dtos/create-todo.dto';
import { CreateTodoResultDto } from '../dtos/create-todo-result.dto';
import { UpdateTodoDto } from '../dtos/update-todo.dto';
import { BoardsService } from '../services/boards.service';
import { PaginationQueryDto } from '../dtos/pagination-query.dto';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Resolver()
export class BoardsResolver {
	constructor(
		private readonly boardsService: BoardsService,
		private readonly i18n: I18nService,
	) {}

	private getAuthenticatedUser(context: { req?: AuthenticatedRequest }): AuthenticatedUser {
		const user = context.req?.user;
		if (!user) {
			throw new UnauthorizedException({ errorMessage: this.i18n.t('error.accessDenied') });
		}

		return user;
	}

	@Query(() => GetBoardsResultDto)
	@UseGuards(JwtAuthGuard)
	public async getBoards(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('query', { type: () => PaginationQueryDto, nullable: true }) query?: PaginationQueryDto,
	): Promise<GetBoardsResultDto> {
		const user = this.getAuthenticatedUser(context);

		return this.boardsService.getAllBoards(
			user.id,
			query?.page,
			query?.limit,
			query?.search,
		);
	}

	@Mutation(() => CreateBoardResultDto)
	@UseGuards(JwtAuthGuard)
	public async createBoard(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('data', { type: () => CreateBoardDto }) data: CreateBoardDto,
	): Promise<CreateBoardResultDto> {
		const user = this.getAuthenticatedUser(context);

		return this.boardsService.createBoard(user.id, data.name);
	}

	@Mutation(() => Boolean)
	@UseGuards(JwtAuthGuard)
	public async renameBoard(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
		@Args('data', { type: () => RenameBoardDto }) data: RenameBoardDto,
	): Promise<boolean> {
		const user = this.getAuthenticatedUser(context);

		await this.boardsService.renameBoard(user.id, boardId, data.name);
		return true;
	}

	@Mutation(() => Boolean)
	@UseGuards(JwtAuthGuard)
	public async deleteBoard(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
	): Promise<boolean> {
		const user = this.getAuthenticatedUser(context);

		await this.boardsService.deleteBoard(user.id, boardId);
		return true;
	}

	@Query(() => GetTodosResultDto)
	@UseGuards(JwtAuthGuard)
	public async getTodos(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
		@Args('query', { type: () => PaginationQueryDto, nullable: true }) query?: PaginationQueryDto,
	): Promise<GetTodosResultDto> {
		const user = this.getAuthenticatedUser(context);

		return this.boardsService.getAllTodos(
			user.id,
			boardId,
			query?.page,
			query?.limit,
			query?.search,
		);
	}

	@Mutation(() => CreateTodoResultDto)
	@UseGuards(JwtAuthGuard)
	public async createTodo(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
		@Args('data', { type: () => CreateTodoDto }) data: CreateTodoDto,
	): Promise<CreateTodoResultDto> {
		const user = this.getAuthenticatedUser(context);

		return this.boardsService.createTodo(user.id, boardId, data.name, data.description, data.tags);
	}

	@Mutation(() => Boolean)
	@UseGuards(JwtAuthGuard)
	public async updateTodo(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
		@Args('todoId', { type: () => String }) todoId: string,
		@Args('data', { type: () => UpdateTodoDto }) data: UpdateTodoDto,
	): Promise<boolean> {
		const user = this.getAuthenticatedUser(context);

		await this.boardsService.updateTodo(user.id, boardId, todoId, data);
		return true;
	}

	@Mutation(() => Boolean)
	@UseGuards(JwtAuthGuard)
 	public async deleteTodo(
		@Context() context: { req?: AuthenticatedRequest },
		@Args('boardId', { type: () => String }) boardId: string,
		@Args('todoId', { type: () => String }) todoId: string,
	): Promise<boolean> {
		const user = this.getAuthenticatedUser(context);

		await this.boardsService.deleteTodo(user.id, boardId, todoId);
		return true;
	}
}