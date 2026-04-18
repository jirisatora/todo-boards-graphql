import { Collection, Entity, ManyToOne, OneToMany, PrimaryKey, Property } from '@mikro-orm/core';
import { User } from '../../user/entities/user.entity';
import { Tag } from './tag.entity';
import { Todo } from './todo.entity';

@Entity({ tableName: 'boards' })
export class Board {
	@PrimaryKey()
	id!: number;

	@Property({ length: 255 })
	name: string;

	@ManyToOne(() => User)
	owner: User;

	@OneToMany(() => Todo, todo => todo.board)
	todos = new Collection<Todo>(this);

	@OneToMany(() => Tag, tag => tag.board)
	tags = new Collection<Tag>(this);

	constructor(name: string, owner: User) {
		this.name = name;
		this.owner = owner;
	}
}
