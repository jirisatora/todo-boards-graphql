import { EntityManager } from '@mikro-orm/postgresql';
import { NestExpressApplication } from '@nestjs/platform-express';
import { I18nService } from 'nestjs-i18n';
import request, { type Response } from 'supertest';
import { HashIdUtil } from '../src/common/utils/hash-id.util';
import { RedisService } from '../src/db/redis/redis.service';
import { Board } from '../src/modules/boards/entities/board.entity';
import { Tag } from '../src/modules/boards/entities/tag.entity';
import { Todo } from '../src/modules/boards/entities/todo.entity';
import { EmailVerificationToken } from '../src/modules/user/entities/email-verification-token.entity';
import { User } from '../src/modules/user/entities/user.entity';
import { cleanupDatabase, createTestApp } from './e2e-testing.utils';

type RegisterPayload = {
	userName: string;
	email: string;
	password: string;
};

type GraphqlErrorExtensions = {
	statusCode?: number;
	errorMessage?: string;
	validationErrors?: Record<string, string>;
};

describe('BoardsResolver (e2e)', () => {
	let app: NestExpressApplication;
	let em: EntityManager;
	let redisService: RedisService;
	let i18n: I18nService;
	let registerSequence = 0;

	const registerMutation = `
		mutation Register($data: RegisterDto!) {
			register(data: $data) {
				userId
			}
		}
	`;

	const loginMutation = `
		mutation Login($data: LoginDto!) {
			login(data: $data) {
				accessToken
				refreshToken
			}
		}
	`;

	const verifyEmailMutation = `
		mutation VerifyEmail($userId: String, $token: String) {
			verifyEmail(userId: $userId, token: $token)
		}
	`;

	const getBoardsQuery = `
		query GetBoards($query: PaginationQueryDto) {
			getBoards(query: $query) {
				boards {
					id
					name
				}
				page
				pageCount
			}
		}
	`;

	const createBoardMutation = `
		mutation CreateBoard($data: CreateBoardDto!) {
			createBoard(data: $data) {
				boardId
			}
		}
	`;

	const renameBoardMutation = `
		mutation RenameBoard($boardId: String!, $data: RenameBoardDto!) {
			renameBoard(boardId: $boardId, data: $data)
		}
	`;

	const deleteBoardMutation = `
		mutation DeleteBoard($boardId: String!) {
			deleteBoard(boardId: $boardId)
		}
	`;

	const getTodosQuery = `
		query GetTodos($boardId: String!, $query: PaginationQueryDto) {
			getTodos(boardId: $boardId, query: $query) {
				todos {
					id
					name
					description
					done
					tags {
						id
						name
					}
				}
				page
				pageCount
			}
		}
	`;

	const createTodoMutation = `
		mutation CreateTodo($boardId: String!, $data: CreateTodoDto!) {
			createTodo(boardId: $boardId, data: $data) {
				todoId
			}
		}
	`;

	const updateTodoMutation = `
		mutation UpdateTodo($boardId: String!, $todoId: String!, $data: UpdateTodoDto!) {
			updateTodo(boardId: $boardId, todoId: $todoId, data: $data)
		}
	`;

	const deleteTodoMutation = `
		mutation DeleteTodo($boardId: String!, $todoId: String!) {
			deleteTodo(boardId: $boardId, todoId: $todoId)
		}
	`;

	const createRegisterPayload = (): RegisterPayload => {
		registerSequence += 1;

		return {
			userName: `BoardUser${registerSequence}`,
			email: `board.user.${registerSequence}@example.com`,
			password: 'Password1!',
		};
	};

	const graphqlRequest = async (
		query: string,
		variables?: Record<string, unknown>,
		options?: { token?: string },
	): Promise<Response> => {
		let req = request(app.getHttpServer())
			.post('/graphql')
			.send({ query, variables });

		if (options?.token) {
			req = req.set('Authorization', `Bearer ${options.token}`);
		}

		return req.expect(200);
	};

	const getGraphqlErrorExtensions = (response: Response): GraphqlErrorExtensions => {
		expect(response.body.errors).toBeDefined();
		expect(response.body.errors).toHaveLength(1);

		const extensions = response.body.errors[0].extensions as GraphqlErrorExtensions & { code?: string };
		const { code: _code, ...filteredExtensions } = extensions;

		return filteredExtensions;
	};

	const registerUser = async (): Promise<RegisterPayload & { userId: string }> => {
		const payload = createRegisterPayload();
		const response = await graphqlRequest(registerMutation, { data: payload });

		expect(response.body.errors).toBeUndefined();
		expect(response.body.data).toEqual({
			register: {
				userId: expect.any(String),
			},
		});

		return {
			...payload,
			userId: response.body.data.register.userId,
		};
	};

	const loginUser = async (email: string, password: string): Promise<{ accessToken: string; refreshToken: string }> => {
		const response = await graphqlRequest(loginMutation, {
			data: { email, password },
		});

		expect(response.body.errors).toBeUndefined();
		expect(response.body.data).toEqual({
			login: {
				accessToken: expect.any(String),
				refreshToken: expect.any(String),
			},
		});

		return response.body.data.login;
	};

	const verifyUserEmail = async (email: string): Promise<void> => {
		const db = em.fork();
		const user = await db.findOneOrFail(User, { email });
		const token = await db.findOneOrFail(EmailVerificationToken, { user: { id: user.id } });

		const response = await graphqlRequest(verifyEmailMutation, {
			userId: user.getHashedId(),
			token: token.token,
		});

		expect(response.body.errors).toBeUndefined();
		expect(response.body.data).toEqual({ verifyEmail: true });
	};

	const createAuthenticatedUser = async (): Promise<{
		payload: RegisterPayload & { userId: string };
		user: User;
		accessToken: string;
	}> => {
		const payload = await registerUser();
		await verifyUserEmail(payload.email);
		const { accessToken } = await loginUser(payload.email, payload.password);
		const user = await em.fork().findOneOrFail(User, { email: payload.email });

		return { payload, user, accessToken };
	};

	const createBoardEntity = async (ownerId: number, name: string): Promise<Board> => {
		const db = em.fork();
		const owner = await db.findOneOrFail(User, { id: ownerId });
		const board = new Board(name, owner);
		db.persist(board);
		await db.flush();
		return board;
	};

	const createTodoEntity = async (boardId: number, name: string, description: string, done = false): Promise<Todo> => {
		const db = em.fork();
		const board = await db.findOneOrFail(Board, { id: boardId });
		const todo = new Todo(name, description, board);
		todo.done = done;
		db.persist(todo);
		await db.flush();
		return todo;
	};

	const createTagEntity = async (boardId: number, name: string): Promise<Tag> => {
		const db = em.fork();
		const board = await db.findOneOrFail(Board, { id: boardId });
		const tag = new Tag(name, board);
		db.persist(tag);
		await db.flush();
		return tag;
	};

	const attachTagToTodo = async (todoId: number, tagId: number): Promise<void> => {
		const db = em.fork();
		const todo = await db.findOneOrFail(Todo, { id: todoId }, { populate: ['tags'] });
		const tag = await db.findOneOrFail(Tag, { id: tagId });
		todo.tags.add(tag);
		await db.flush();
	};

	beforeAll(async () => {
		app = await createTestApp();
		em = app.get(EntityManager);
		redisService = app.get(RedisService);
		i18n = app.get(I18nService);
	});

	beforeEach(async () => {
		registerSequence = 0;
		if (app) {
			await cleanupDatabase(app);
			await redisService.getClient().flushDb();
		}
	});

	afterAll(async () => {
		if (app) {
			await app.close();
		}
	});

	describe('getBoards', () => {
		it('should return accessDenied when no authorization token is provided', async () => {
			const response = await graphqlRequest(getBoardsQuery);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('error.accessDenied'),
			});
		});

		it('should return only boards that belong to the authenticated user in descending id order', async () => {
			const firstUser = await createAuthenticatedUser();
			const secondUser = await createAuthenticatedUser();

			const olderBoard = await createBoardEntity(firstUser.user.id, 'Older board');
			const newerBoard = await createBoardEntity(firstUser.user.id, 'Newer board');
			await createBoardEntity(secondUser.user.id, 'Foreign board');

			const response = await graphqlRequest(getBoardsQuery, undefined, { token: firstUser.accessToken });

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({
				getBoards: {
					boards: [
						{ id: HashIdUtil.encode(newerBoard.id), name: 'Newer board' },
						{ id: HashIdUtil.encode(olderBoard.id), name: 'Older board' },
					],
					page: 1,
					pageCount: 1,
				},
			});
		});
	});

	describe('createBoard', () => {
		it('should create a board and persist owner relation', async () => {
			const { accessToken, user } = await createAuthenticatedUser();

			const response = await graphqlRequest(
				createBoardMutation,
				{ data: { name: 'Sprint board' } },
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({
				createBoard: {
					boardId: expect.any(String),
				},
			});

			const boardId = HashIdUtil.decode(response.body.data.createBoard.boardId);
			expect(boardId).not.toBeNull();

			const board = await em.fork().findOneOrFail(Board, { id: boardId! }, { populate: ['owner'] });
			expect(board.name).toBe('Sprint board');
			expect(board.owner.id).toBe(user.id);
		});
	});

	describe('renameBoard', () => {
		it('should return boardNotFound when board id is invalid', async () => {
			const { accessToken } = await createAuthenticatedUser();

			const response = await graphqlRequest(
				renameBoardMutation,
				{ boardId: 'invalid-board-id', data: { name: 'Renamed board' } },
				{ token: accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 404,
				errorMessage: i18n.t('boards.error.boardNotFound'),
			});
		});

		it('should rename an owned board', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Original name');

			const response = await graphqlRequest(
				renameBoardMutation,
				{ boardId: HashIdUtil.encode(board.id), data: { name: 'Renamed board' } },
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ renameBoard: true });

			const freshBoard = await em.fork().findOneOrFail(Board, { id: board.id });
			expect(freshBoard.name).toBe('Renamed board');
		});
	});

	describe('deleteBoard', () => {
		it('should return boardNotFound when trying to delete a board owned by another user', async () => {
			const firstUser = await createAuthenticatedUser();
			const secondUser = await createAuthenticatedUser();
			const board = await createBoardEntity(secondUser.user.id, 'Foreign board');

			const response = await graphqlRequest(
				deleteBoardMutation,
				{ boardId: HashIdUtil.encode(board.id) },
				{ token: firstUser.accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 404,
				errorMessage: i18n.t('boards.error.boardNotFound'),
			});
		});

		it('should delete the board and all its todos', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Board to delete');
			const todo = await createTodoEntity(board.id, 'Todo to delete', 'desc');

			const response = await graphqlRequest(
				deleteBoardMutation,
				{ boardId: HashIdUtil.encode(board.id) },
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ deleteBoard: true });
			expect(await em.fork().findOne(Board, { id: board.id })).toBeNull();
			expect(await em.fork().findOne(Todo, { id: todo.id })).toBeNull();
		});
	});

	describe('getTodos', () => {
		it('should return boardNotFound when board id is invalid', async () => {
			const { accessToken } = await createAuthenticatedUser();

			const response = await graphqlRequest(
				getTodosQuery,
				{ boardId: 'invalid-board-id' },
				{ token: accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 404,
				errorMessage: i18n.t('boards.error.boardNotFound'),
			});
		});

		it('should return todos for the selected board in descending id order', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Work board');
			const otherBoard = await createBoardEntity(user.id, 'Other board');

			const olderTodo = await createTodoEntity(board.id, 'Older todo', 'first');
			const newerTodo = await createTodoEntity(board.id, 'Newer todo', 'second', true);
			const urgentTag = await createTagEntity(board.id, 'urgent');
			const backendTag = await createTagEntity(board.id, 'backend');
			await attachTagToTodo(newerTodo.id, urgentTag.id);
			await attachTagToTodo(newerTodo.id, backendTag.id);
			await createTodoEntity(otherBoard.id, 'Foreign todo', 'hidden');

			const response = await graphqlRequest(
				getTodosQuery,
				{ boardId: HashIdUtil.encode(board.id) },
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data.getTodos.page).toBe(1);
			expect(response.body.data.getTodos.pageCount).toBe(1);
			expect(response.body.data.getTodos.todos).toHaveLength(2);
			expect(response.body.data.getTodos.todos[0]).toMatchObject({
				id: HashIdUtil.encode(newerTodo.id),
				name: 'Newer todo',
				description: 'second',
				done: true,
			});
			expect(response.body.data.getTodos.todos[0].tags).toHaveLength(2);
			expect(response.body.data.getTodos.todos[0].tags).toEqual(expect.arrayContaining([
				{ id: HashIdUtil.encode(backendTag.id), name: 'backend' },
				{ id: HashIdUtil.encode(urgentTag.id), name: 'urgent' },
			]));
			expect(response.body.data.getTodos.todos[1]).toEqual({
				id: HashIdUtil.encode(olderTodo.id),
				name: 'Older todo',
				description: 'first',
				done: false,
				tags: [],
			});
		});
	});

	describe('createTodo', () => {
		it('should return boardNotFound when board id is invalid', async () => {
			const { accessToken } = await createAuthenticatedUser();

			const response = await graphqlRequest(
				createTodoMutation,
				{
					boardId: 'invalid-board-id',
					data: { name: 'Ship release', description: 'Finish changelog' },
				},
				{ token: accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 404,
				errorMessage: i18n.t('boards.error.boardNotFound'),
			});
		});

		it('should create a todo, persist it as not done and normalize tags', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Tasks');

			const response = await graphqlRequest(
				createTodoMutation,
				{
					boardId: HashIdUtil.encode(board.id),
					data: {
						name: 'Ship release',
						description: 'Finish changelog',
						tags: [' api ', 'urgent', 'API', ''],
					},
				},
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({
				createTodo: {
					todoId: expect.any(String),
				},
			});

			const todoId = HashIdUtil.decode(response.body.data.createTodo.todoId);
			expect(todoId).not.toBeNull();

			const todo = await em.fork().findOneOrFail(Todo, { id: todoId! }, { populate: ['board', 'tags'] });
			expect(todo.name).toBe('Ship release');
			expect(todo.description).toBe('Finish changelog');
			expect(todo.done).toBe(false);
			expect(todo.board.id).toBe(board.id);
			expect(todo.tags.getItems().map(tag => tag.name).sort()).toEqual(['api', 'urgent']);
		});
	});

	describe('updateTodo', () => {
		it('should return todoUpdateEmpty when no update fields are provided', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Tasks');
			const todo = await createTodoEntity(board.id, 'Original todo', 'desc');

			const response = await graphqlRequest(
				updateTodoMutation,
				{ boardId: HashIdUtil.encode(board.id), todoId: HashIdUtil.encode(todo.id), data: {} },
				{ token: accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('boards.error.todoUpdateEmpty'),
			});
		});

		it('should update todo fields and replace tags', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Tasks');
			const todo = await createTodoEntity(board.id, 'Original todo', 'Initial desc');
			const oldTag = await createTagEntity(board.id, 'legacy');
			await attachTagToTodo(todo.id, oldTag.id);

			const response = await graphqlRequest(
				updateTodoMutation,
				{
					boardId: HashIdUtil.encode(board.id),
					todoId: HashIdUtil.encode(todo.id),
					data: {
						name: 'Updated todo',
						description: 'Updated desc',
						done: true,
						tags: ['backend', ' urgent ', 'backend'],
					},
				},
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ updateTodo: true });

			const freshTodo = await em.fork().findOneOrFail(Todo, { id: todo.id }, { populate: ['tags'] });
			expect(freshTodo.name).toBe('Updated todo');
			expect(freshTodo.description).toBe('Updated desc');
			expect(freshTodo.done).toBe(true);
			expect(freshTodo.tags.getItems().map(tag => tag.name).sort()).toEqual(['backend', 'urgent']);
		});
	});

	describe('deleteTodo', () => {
		it('should return todoNotFound when todo id is invalid', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Tasks');

			const response = await graphqlRequest(
				deleteTodoMutation,
				{ boardId: HashIdUtil.encode(board.id), todoId: 'invalid-todo-id' },
				{ token: accessToken },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 404,
				errorMessage: i18n.t('boards.error.todoNotFound'),
			});
		});

		it('should delete the selected todo', async () => {
			const { accessToken, user } = await createAuthenticatedUser();
			const board = await createBoardEntity(user.id, 'Tasks');
			const todo = await createTodoEntity(board.id, 'Todo to remove', 'desc');

			const response = await graphqlRequest(
				deleteTodoMutation,
				{ boardId: HashIdUtil.encode(board.id), todoId: HashIdUtil.encode(todo.id) },
				{ token: accessToken },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ deleteTodo: true });
			expect(await em.fork().findOne(Todo, { id: todo.id })).toBeNull();
		});
	});
});