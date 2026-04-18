import { Entity, OneToOne, PrimaryKey, Property } from '@mikro-orm/core';
import { User } from '../../user/entities/user.entity';

@Entity({ tableName: 'refresh_tokens' })
export class RefreshToken {
    @PrimaryKey()
    id!: number;

    @Property()
    tokenHash: string;

    @Property()
    expiresAt: Date;

    @OneToOne(() => User, {
        owner: true,
        unique: true,
        deleteRule: 'cascade',
        updateRule: 'cascade',
    })
    user: User;

    constructor(tokenHash: string, expiresAt: Date, user: User) {
        this.tokenHash = tokenHash;
        this.expiresAt = expiresAt;
        this.user = user;
    }
}
