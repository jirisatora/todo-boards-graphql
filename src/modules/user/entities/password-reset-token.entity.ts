import { Entity, OneToOne, PrimaryKey, Property } from '@mikro-orm/core';
import { User } from './user.entity';

@Entity({ tableName: 'password_reset_tokens' })
export class PasswordResetToken {
    @PrimaryKey()
    id!: number;

    @Property()
    token: string;

    @Property()
    expiresAt: Date;

    @OneToOne(() => User, {
        owner: true,
        unique: true,
        deleteRule: 'cascade',
        updateRule: 'cascade',
    })
    user: User;

    constructor(token: string, expiresAt: Date, user: User) {
        this.token = token;
        this.expiresAt = expiresAt;
        this.user = user;
    }
}