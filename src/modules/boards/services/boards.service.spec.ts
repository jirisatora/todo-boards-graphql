import { getRepositoryToken } from '@mikro-orm/nestjs';
import { EntityManager, EntityRepository } from '@mikro-orm/postgresql';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { I18nService } from 'nestjs-i18n';
import { HashIdUtil } from 'src/common/utils/hash-id.util';
import { User } from 'src/modules/user/entities/user.entity';
import { Board } from '../entities/board.entity';
import { Tag } from '../entities/tag.entity';
import { Todo } from '../entities/todo.entity';
import { BoardsService } from './boards.service';

describe('BoardsService', () => {
	let service: BoardsService;
	let i18nService: jest.Mocked<I18nService>;
	let em: jest.Mocked<EntityManager>;
	let boardRepository: jest.Mocked<EntityRepository<Board>>;
	let todoRepository: jest.Mocked<EntityRepository<Todo>>;
	let tagRepository: jest.Mocked<EntityRepository<Tag>>;
	let userRepository: jest.Mocked<EntityRepository<User>>;

	beforeEach(async () => {
		i18nService = {
			t: jest.fn((key: string) => key),
		} as unknown as jest.Mocked<I18nService>;

		boardRepository = {
			findOne: jest.fn(),
			find: jest.fn(),
			create: jest.fn(),
			findAndCount: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<Board>>;

		todoRepository = {
			findOne: jest.fn(),
			find: jest.fn(),
			create: jest.fn(),
			findAndCount: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<Todo>>;

		tagRepository = {
			find: jest.fn(),
			create: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<Tag>>;

		userRepository = {
			findOne: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<User>>;

		em = {
			persist: jest.fn(),
			remove: jest.fn(),
			flush: jest.fn(),
			transactional: jest.fn(),
		} as unknown as jest.Mocked<EntityManager>;

		em.persist.mockReturnValue(em);
		em.remove.mockReturnValue(em);
		em.flush.mockResolvedValue(undefined);

		jest.spyOn(HashIdUtil, 'decode').mockImplementation((value: string) => {
			if (value === 'user-hash') return 1;
			if (value === 'board-hash') return 2;
			if (value === 'todo-hash') return 3;
			return null;
		});
		jest.spyOn(HashIdUtil, 'encode').mockImplementation((value: number) => `encoded-${value}`);

		const module: TestingModule = await Test.createTestingModule({
			providers: [
				BoardsService,
				{ provide: I18nService, useValue: i18nService },
				{ provide: EntityManager, useValue: em },
				{ provide: getRepositoryToken(Board), useValue: boardRepository },
				{ provide: getRepositoryToken(Todo), useValue: todoRepository },
				{ provide: getRepositoryToken(Tag), useValue: tagRepository },
				{ provide: getRepositoryToken(User), useValue: userRepository },
			],
		}).compile();

		service = module.get<BoardsService>(BoardsService);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		jest.clearAllMocks();
	});

	describe('createBoard', () => {
		it('should throw forbidden when user id cannot be decoded', async () => {
			const promise = service.createBoard('invalid-user', 'Project board');

			await expect(promise).rejects.toBeInstanceOf(ForbiddenException);
			expect(userRepository.findOne).not.toHaveBeenCalled();
		});

		it('should throw forbidden when user does not exist', async () => {
			userRepository.findOne.mockResolvedValue(null);

			const promise = service.createBoard('user-hash', 'Project board');

			await expect(promise).rejects.toBeInstanceOf(ForbiddenException);
			expect(userRepository.findOne).toHaveBeenCalledWith({ id: 1 });
		});

		it('should create board and return encoded id', async () => {
			const user = { id: 1 } as User;
			const board = { id: 15, name: 'Project board', owner: user } as Board;

			userRepository.findOne.mockResolvedValue(user);
			boardRepository.create.mockReturnValue(board);

			const result = await service.createBoard('user-hash', 'Project board');

			expect(result).toEqual({
				boardId: 'encoded-15',
			});
			expect(boardRepository.create).toHaveBeenCalledWith({
				name: 'Project board',
				owner: user,
			});
			expect(em.persist).toHaveBeenCalledWith(board);
			expect(em.flush).toHaveBeenCalled();
		});
	});

	describe('getAllBoards', () => {
		it('should return empty list when user id cannot be decoded', async () => {
			const result = await service.getAllBoards('invalid-user');

			expect(result).toEqual({
				boards: [],
				page: 1,
				pageCount: 1,
			});
			expect(boardRepository.findAndCount).not.toHaveBeenCalled();
		});

		it('should return mapped boards for the user with pagination', async () => {
			boardRepository.findAndCount.mockResolvedValue([
				[
					{ id: 7, name: 'Work' },
					{ id: 4, name: 'Home' },
				] as Board[],
				5,
			]);

			const result = await service.getAllBoards('user-hash', 2, 2);

			expect(result).toEqual({
				boards: [
					{ id: 'encoded-7', name: 'Work' },
					{ id: 'encoded-4', name: 'Home' },
				],
				page: 2,
				pageCount: 3,
			});
			expect(boardRepository.findAndCount).toHaveBeenCalledWith(
				{ owner: 1 },
				{ orderBy: { id: 'desc' }, limit: 2, offset: 2 },
			);
		});
	});

	describe('renameBoard', () => {
		it('should throw board not found when user id cannot be decoded', async () => {
			const promise = service.renameBoard('invalid-user', 'board-hash', 'Renamed');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw board not found when board id cannot be decoded', async () => {
			const promise = service.renameBoard('user-hash', 'invalid-board', 'Renamed');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw board not found when board does not belong to user', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.renameBoard('user-hash', 'board-hash', 'Renamed');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
			expect(boardRepository.findOne).toHaveBeenCalledWith({ id: 2, owner: 1 });
		});

		it('should rename board and persist changes', async () => {
			const board = { id: 2, name: 'Old name' } as Board;
			boardRepository.findOne.mockResolvedValue(board);

			await expect(service.renameBoard('user-hash', 'board-hash', 'New name')).resolves.toBeUndefined();
			expect(board.name).toBe('New name');
			expect(em.persist).toHaveBeenCalledWith(board);
			expect(em.flush).toHaveBeenCalled();
		});
	});

	describe('deleteBoard', () => {
		it('should throw board not found when user id cannot be decoded', async () => {
			const promise = service.deleteBoard('invalid-user', 'board-hash');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw board not found when board id cannot be decoded', async () => {
			const promise = service.deleteBoard('user-hash', 'invalid-board');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw board not found when board does not exist', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.deleteBoard('user-hash', 'board-hash');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should delete board and its todos in a transaction', async () => {
			const board = { id: 2, name: 'Work' } as Board;
			const nativeDelete = jest.fn().mockResolvedValue(1);
			const removeFlush = jest.fn().mockResolvedValue(undefined);
			const remove = jest.fn().mockReturnValue({ flush: removeFlush });
			const txEm = {
				getRepository: jest.fn().mockReturnValue({ nativeDelete }),
				remove,
			} as unknown as EntityManager;

			boardRepository.findOne.mockResolvedValue(board);
			em.transactional.mockImplementation(async callback => callback(txEm));

			await expect(service.deleteBoard('user-hash', 'board-hash')).resolves.toBeUndefined();
			expect(em.transactional).toHaveBeenCalled();
			expect(nativeDelete).toHaveBeenCalledWith({ board: 2 });
			expect(remove).toHaveBeenCalledWith(board);
			expect(removeFlush).toHaveBeenCalled();
		});
	});

	describe('getAllTodos', () => {
		it('should throw board not found when board lookup fails', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.getAllTodos('user-hash', 'board-hash');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should return mapped todos for the board with pagination', async () => {
			const urgentTag = { id: 11, name: 'Urgent' } as Tag;
			const docsTag = { id: 12, name: 'Docs' } as Tag;

			boardRepository.findOne.mockResolvedValue({ id: 2, name: 'Work' } as Board);
			todoRepository.findAndCount.mockResolvedValue([
				[
					{
						id: 9,
						name: 'Ship feature',
						description: 'today',
						done: false,
						tags: { getItems: jest.fn().mockReturnValue([urgentTag]) },
					},
					{
						id: 6,
						name: 'Write docs',
						description: '',
						done: true,
						tags: { getItems: jest.fn().mockReturnValue([docsTag]) },
					},
				] as unknown as Todo[],
				4,
			]);

			const result = await service.getAllTodos('user-hash', 'board-hash', 2, 2);

			expect(result).toEqual({
				todos: [
					{
						id: 'encoded-9',
						name: 'Ship feature',
						description: 'today',
						done: false,
						tags: [{ id: 'encoded-11', name: 'Urgent' }],
					},
					{
						id: 'encoded-6',
						name: 'Write docs',
						description: '',
						done: true,
						tags: [{ id: 'encoded-12', name: 'Docs' }],
					},
				],
				page: 2,
				pageCount: 2,
			});
			expect(todoRepository.findAndCount).toHaveBeenCalledWith(
				{ board: 2 },
				{ orderBy: { id: 'desc' }, limit: 2, offset: 2, populate: ['tags'] },
			);
		});
	});

	describe('createTodo', () => {
		it('should throw board not found when board lookup fails', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.createTodo('user-hash', 'board-hash', 'Task');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should create todo with default description and return encoded id', async () => {
			const board = { id: 2, name: 'Work' } as Board;
			const todo = {
				id: 18,
				name: 'Task',
				description: '',
				done: false,
				board,
				tags: { add: jest.fn() },
			} as unknown as Todo;

			boardRepository.findOne.mockResolvedValue(board);
			tagRepository.find.mockResolvedValue([]);
			todoRepository.create.mockReturnValue(todo);

			const result = await service.createTodo('user-hash', 'board-hash', 'Task');

			expect(result).toEqual({
				todoId: 'encoded-18',
			});
			expect(todoRepository.create).toHaveBeenCalledWith({
				name: 'Task',
				description: '',
				board,
				done: false,
			});
			expect(em.persist).toHaveBeenCalledWith(todo);
			expect(em.flush).toHaveBeenCalled();
		});
	});

	describe('updateTodo', () => {
		it('should throw board not found when board lookup fails', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.updateTodo('user-hash', 'board-hash', 'todo-hash', { name: 'Task' });

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw todo not found when todo id cannot be decoded', async () => {
			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);

			const promise = service.updateTodo('user-hash', 'board-hash', 'invalid-todo', { name: 'Task' });

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw validation error when update payload is empty', async () => {
			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);

			const promise = service.updateTodo('user-hash', 'board-hash', 'todo-hash', {});

			await expect(promise).rejects.toBeInstanceOf(BadRequestException);
		});

		it('should throw todo not found when todo does not exist', async () => {
			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);
			todoRepository.findOne.mockResolvedValue(null);

			const promise = service.updateTodo('user-hash', 'board-hash', 'todo-hash', { name: 'Task' });

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
			expect(todoRepository.findOne).toHaveBeenCalledWith({ id: 3, board: 2 });
		});

		it('should update todo fields and persist changes', async () => {
			const todo = {
				id: 3,
				name: 'Old task',
				description: 'Old description',
				done: false,
				tags: { set: jest.fn() },
			} as unknown as Todo;

			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);
			todoRepository.findOne.mockResolvedValue(todo);

			await expect(service.updateTodo('user-hash', 'board-hash', 'todo-hash', {
				name: 'New task',
				description: 'Updated description',
				done: true,
			})).resolves.toBeUndefined();

			expect(todo).toMatchObject({
				name: 'New task',
				description: 'Updated description',
				done: true,
			});
			expect(em.persist).toHaveBeenCalledWith(todo);
			expect(em.flush).toHaveBeenCalled();
		});
	});

	describe('deleteTodo', () => {
		it('should throw board not found when board lookup fails', async () => {
			boardRepository.findOne.mockResolvedValue(null);

			const promise = service.deleteTodo('user-hash', 'board-hash', 'todo-hash');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw todo not found when todo id cannot be decoded', async () => {
			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);

			const promise = service.deleteTodo('user-hash', 'board-hash', 'invalid-todo');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should throw todo not found when todo does not exist', async () => {
			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);
			todoRepository.findOne.mockResolvedValue(null);

			const promise = service.deleteTodo('user-hash', 'board-hash', 'todo-hash');

			await expect(promise).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should remove todo', async () => {
			const todo = { id: 3, name: 'Task' } as Todo;

			boardRepository.findOne.mockResolvedValue({ id: 2 } as Board);
			todoRepository.findOne.mockResolvedValue(todo);

			await expect(service.deleteTodo('user-hash', 'board-hash', 'todo-hash')).resolves.toBeUndefined();
			expect(em.remove).toHaveBeenCalledWith(todo);
			expect(em.flush).toHaveBeenCalled();
		});
	});
});
