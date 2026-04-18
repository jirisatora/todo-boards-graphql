import { Injectable } from "@nestjs/common";
import { EntityRepository } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import { I18nService } from "nestjs-i18n";
import { User } from "../../user/entities/user.entity";
import { ValidationUtil } from "src/common/utils/validation.util";

@Injectable()
export class AuthValidator {
    constructor(
        private readonly i18n: I18nService,
        @InjectRepository(User)
        private readonly userRepository: EntityRepository<User>
    ) {}

    public async validateUserName(userName: string | undefined): Promise<string | undefined> {
        if (!userName || userName === "") {
            return this.i18n.t("auth.error.userNameEmpty");
        } else if (userName.length < 2 || userName.length > 30) {
            return this.i18n.t("auth.error.userNameOutOfRange", {args: { minLength: 2, maxLength: 30 }});
        } else if (userName.includes(" ")) {
            return this.i18n.t("auth.error.userNameHasSpaces");
        } else if (!/^[A-Za-z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]+$/.test(userName)) {
            return this.i18n.t("auth.error.userNameCanContainOnlyLettersAndNumbers");
        }
        const existingUser = await this.userRepository.findOne({ userName: userName });
        if (existingUser) {
            return this.i18n.t("auth.error.userNameInUse");
        }
    }

    public async validateEmail(email: string | undefined): Promise<string | undefined> {
        if (!email || email === "") {
            return this.i18n.t("auth.error.emailEmpty");
        } else if (!ValidationUtil.isValidEmail(email)) {
            return this.i18n.t("auth.error.emailInvalid");
        } else if (email.length > 255) {
            return this.i18n.t("auth.error.emailTooLong", {args: { maxLength: 255 }});
        }
        const existingUser = await this.userRepository.findOne({ email: email });
        if (existingUser) {
            return this.i18n.t("auth.error.emailInUse");
        }
    }

    public validatePassword(password: string | undefined): string | undefined {
        if (!password || password === "") {
            return this.i18n.t("auth.error.passwordEmpty");
        } else if (password.length < 8) {
            return this.i18n.t("auth.error.passwordMinLength", { args: { minLength: 8 } });
        } else if (password.length > 200) {
            return this.i18n.t("auth.error.passwordMaxLength", { args: { maxLength: 200 } });
        } else if (!/\d/.test(password)) {
            return this.i18n.t("auth.error.passwordMustContainNumber");
        } else if (!/[a-z]/.test(password)) {
            return this.i18n.t("auth.error.passwordMustContainLowercase");
        } else if (!/[A-Z]/.test(password)) {
            return this.i18n.t("auth.error.passwordMustContainUppercase");
        } else if (!/[^A-Za-z0-9]/.test(password)) {
            return this.i18n.t("auth.error.passwordMustContainNonAlphanumeric");
        } else if (!ValidationUtil.containsUniqueChars(password, 4)) {
            return this.i18n.t("auth.error.passwordMinUniqueChars", { args: { minUniqueChars: 4 } });
        }
    }
}