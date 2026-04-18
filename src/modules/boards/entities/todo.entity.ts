import { Collection, Entity, ManyToMany, ManyToOne, PrimaryKey, Property } from '@mikro-orm/core';
import { Board } from './board.entity';
import { Tag } from './tag.entity';

@Entity({ tableName: 'todos' })
export class Todo {
	@PrimaryKey()
	id!: number;

	@Property({ length: 255 })
	name: string;

	@Property({ type: 'text' })
	description: string;

	@Property({ default: false })
	done = false;

	@ManyToOne(() => Board)
	board: Board;

	@ManyToMany(() => Tag, tag => tag.todos, { owner: true, pivotTable: 'todos_tags' })
	tags = new Collection<Tag>(this);

	constructor(name: string, description: string, board: Board) {
		this.name = name;
		this.description = description;
		this.board = board;
	}
}
