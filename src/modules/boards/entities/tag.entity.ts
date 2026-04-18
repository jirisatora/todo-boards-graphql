import { Collection, Entity, ManyToMany, ManyToOne, PrimaryKey, Property } from '@mikro-orm/core';
import { Board } from './board.entity';
import { Todo } from './todo.entity';

@Entity({ tableName: 'tags' })
export class Tag {
	@PrimaryKey()
	id!: number;

	@Property({ length: 64 })
	name: string;

	@ManyToOne(() => Board, { deleteRule: 'cascade' })
	board: Board;

	@ManyToMany(() => Todo, todo => todo.tags)
	todos = new Collection<Todo>(this);

	constructor(name: string, board: Board) {
		this.name = name;
		this.board = board;
	}
}
