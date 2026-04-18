import { Test, TestingModule } from "@nestjs/testing";
import { EntityRepository } from "@mikro-orm/core";
import { getRepositoryToken } from "@mikro-orm/nestjs";
import { I18nService } from "nestjs-i18n";
import { AuthValidator } from "./auth.validator";
import { User } from "../../user/entities/user.entity";

describe("AuthValidator", () => {
    let authValidator: AuthValidator;
    let i18nService: jest.Mocked<I18nService>;
    let userRepository: jest.Mocked<EntityRepository<User>>;

    beforeEach(async () => {
        userRepository = {
            findOne: jest.fn(),
        } as unknown as jest.Mocked<EntityRepository<User>>;

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AuthValidator,
                {
                    provide: I18nService,
                    useValue: {
                        t: jest.fn((key: string) => key),
                    },
                },
                {
                    provide: getRepositoryToken(User),
                    useValue: userRepository,
                },
            ],
        }).compile();

        authValidator = module.get<AuthValidator>(AuthValidator);
        i18nService = module.get(I18nService) as jest.Mocked<I18nService>;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe("validateUserName", () => {
        it("should return undefined when user name is valid", async () => {
            const userName = "Jirkasa123";
            userRepository.findOne.mockResolvedValue(null);

            const error = await authValidator.validateUserName(userName);

            expect(error).toBeUndefined();
            expect(userRepository.findOne).toHaveBeenCalledWith({ userName: userName });
        });

        it("should return error when user name is empty", async () => {
            const userName = "";

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameEmpty");
        });

        it("should return error when user name is undefined", async () => {
            const userName = undefined;

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameEmpty");
        });

        it("should return error when user name is shorter than 2 characters", async () => {
            const userName = "a";

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameOutOfRange");
        });

        it("should return error when user name is longer than 30 characters", async () => {
            const userName = "a".repeat(31);

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameOutOfRange");
        });

        it("should return error when user name contains spaces", async () => {
            const userName = "user name";

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameHasSpaces");
        });

        it("should return error when user name contains invalid characters", async () => {
            const userName = "user-name";

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameCanContainOnlyLettersAndNumbers");
        });

        it("should return error when user name is already taken", async () => {
            const userName = "ExistingUser";
            userRepository.findOne.mockResolvedValue({} as User);

            const error = await authValidator.validateUserName(userName);

            expect(error).toBe("auth.error.userNameInUse");
            expect(userRepository.findOne).toHaveBeenCalledWith({ userName: userName });
        });

        it("should return undefined when user name contains diacritics", async () => {
            const userName = "Jirkašá123";
            userRepository.findOne.mockResolvedValue(null);

            const error = await authValidator.validateUserName(userName);

            expect(error).toBeUndefined();
            expect(userRepository.findOne).toHaveBeenCalledWith({ userName: userName });
        });
    });

    describe("validateEmail", () => {
        it("should return undefined when email is valid", async () => {
            const email = "test@example.com";
            userRepository.findOne.mockResolvedValue(null);

            const error = await authValidator.validateEmail(email);

            expect(error).toBeUndefined();
            expect(userRepository.findOne).toHaveBeenCalledWith({ email: email });
        });

        it("should return error when email is empty", async () => {
            const email = "";

            const error = await authValidator.validateEmail(email);

            expect(error).toBe("auth.error.emailEmpty");
        });

        it("should return error when email is undefined", async () => {
            const email = undefined;

            const error = await authValidator.validateEmail(email);

            expect(error).toBe("auth.error.emailEmpty");
        });

        it("should return error when email is invalid", async () => {
            const email = "invalid-email";

            const error = await authValidator.validateEmail(email);

            expect(error).toBe("auth.error.emailInvalid");
        });

        it("should return error when email is longer than 255 characters", async () => {
            const email = "a".repeat(256) + "@example.com";

            const error = await authValidator.validateEmail(email);

            expect(error).toBe("auth.error.emailTooLong");
        });

        it("should return error when email is already taken", async () => {
            const email = "test@example.com";
            userRepository.findOne.mockResolvedValue({} as User);

            const error = await authValidator.validateEmail(email);

            expect(error).toBe("auth.error.emailInUse");
            expect(userRepository.findOne).toHaveBeenCalledWith({ email: email });
        });
    });

    describe("validatePassword", () => {
        it("should return undefined when password is valid", () => {
            const password = "Password1$";

            const error = authValidator.validatePassword(password);

            expect(error).toBeUndefined();
        });

        it("should return error when password is empty", () => {
            const password = "";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordEmpty");
        });

        it("should return error when password is undefined", () => {
            const password = undefined;

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordEmpty");
        });

        it("should return error when password is shorter than 8 characters", () => {
            const password = "Pass1$";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMinLength");
        });

        it("should return error when password is longer than 200 characters", () => {
            const password = "P".repeat(201) + "1$";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMaxLength");
        });

        it("should return error when password does not contain a number", () => {
            const password = "Password$";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMustContainNumber");
        });

        it("should return error when password does not contain a lowercase letter", () => {
            const password = "PASSWORD1$";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMustContainLowercase");
        });

        it("should return error when password does not contain an uppercase letter", () => {
            const password = "password1$";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMustContainUppercase");
        });

        it("should return error when password does not contain non-alphanumeric characters", () => {
            const password = "Password1";

            const error = authValidator.validatePassword(password);

            expect(error).toBe("auth.error.passwordMustContainNonAlphanumeric");
        });
    });
});