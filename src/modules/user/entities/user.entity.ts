import { Entity, Opt, OptionalProps, PrimaryKey, Property } from '@mikro-orm/core';
import { HashIdUtil } from '../../../common/utils/hash-id.util';

@Entity({ tableName: 'users' })
export class User {
    [OptionalProps]?: 'emailVerified';

    @PrimaryKey()
    id!: number;

    @Property({ unique: true, length: 30 })
    userName: string;

    @Property({ unique: true, length: 255 })
    email: string;

    @Property({ default: false })
    emailVerified: Opt<boolean> = false;

    @Property()
    passwordHash: string;

    constructor(userName: string, email: string, passwordHash: string) {
        this.userName = userName;
        this.email = email;
        this.passwordHash = passwordHash;
    }

    public getHashedId(): string {
        return HashIdUtil.encode(this.id);
    }
}
