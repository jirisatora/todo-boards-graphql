import { EntityManager } from '@mikro-orm/postgresql';
import { NestExpressApplication } from '@nestjs/platform-express';
import { I18nService } from 'nestjs-i18n';
import request, { type Response } from 'supertest';
import { RedisService } from '../src/db/redis/redis.service';
import { RefreshToken } from '../src/modules/auth/entities/refresh-token.entity';
import { LoginAttemptService } from '../src/modules/auth/services/login-attempt.service';
import { ResetPasswordAttemptService } from '../src/modules/auth/services/reset-password-attempt.service';
import { AuthUtil } from '../src/modules/auth/utils/auth.util';
import { EmailVerificationToken } from '../src/modules/user/entities/email-verification-token.entity';
import { PasswordResetToken } from '../src/modules/user/entities/password-reset-token.entity';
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

describe('AuthResolver (e2e)', () => {
	let app: NestExpressApplication;
	let em: EntityManager;
	let redisService: RedisService;
	let loginAttemptService: LoginAttemptService;
	let resetPasswordAttemptService: ResetPasswordAttemptService;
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

	const refreshTokenMutation = `
		mutation RefreshToken($data: RefreshTokenDto!) {
			refreshToken(data: $data) {
				accessToken
				refreshToken
			}
		}
	`;

	const logoutMutation = `
		mutation Logout($data: RefreshTokenDto!) {
			logout(data: $data)
		}
	`;

	const resendVerificationEmailMutation = `
		mutation ResendVerificationEmail {
			resendVerificationEmail
		}
	`;

	const verifyEmailMutation = `
		mutation VerifyEmail($userId: String, $token: String) {
			verifyEmail(userId: $userId, token: $token)
		}
	`;

	const deleteUnverifiedAccountMutation = `
		mutation DeleteUnverifiedAccount($userId: String, $token: String) {
			deleteUnverifiedAccount(userId: $userId, token: $token)
		}
	`;

	const forgottenPasswordMutation = `
		mutation ForgottenPassword($data: ForgottenPasswordDto!) {
			forgottenPassword(data: $data)
		}
	`;

	const resetPasswordMutation = `
		mutation ResetPassword($data: ResetPasswordDto!) {
			resetPassword(data: $data)
		}
	`;

	const getMeQuery = `
		query GetMe {
			getMe {
				id
				userName
				emailVerified
			}
		}
	`;

	const createRegisterPayload = (overrides?: Partial<RegisterPayload>): RegisterPayload => {
		registerSequence += 1;

		return {
			userName: `TestUser${registerSequence}`,
			email: `test.user.${registerSequence}@example.com`,
			password: 'Password1!',
			...overrides,
		};
	};

	const graphqlRequest = async (
		query: string,
		variables?: Record<string, unknown>,
		options?: { token?: string; ipAddress?: string },
	): Promise<Response> => {
		let req = request(app.getHttpServer())
			.post('/graphql')
			.send({ query, variables });

		if (options?.token) {
			req = req.set('Authorization', `Bearer ${options.token}`);
		}

		if (options?.ipAddress) {
			req = req.set('x-forwarded-for', options.ipAddress);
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

	const registerUser = async (overrides?: Partial<RegisterPayload>): Promise<RegisterPayload & { userId: string }> => {
		const payload = createRegisterPayload(overrides);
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

	const loginUser = async (
		email: string,
		password: string,
		options?: { ipAddress?: string },
	): Promise<{ accessToken: string; refreshToken: string }> => {
		const response = await graphqlRequest(
			loginMutation,
			{ data: { email, password } },
			{ ipAddress: options?.ipAddress },
		);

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
		const { user, token } = await getVerificationToken(email);

		const response = await graphqlRequest(verifyEmailMutation, {
			userId: user.getHashedId(),
			token: token.token,
		});

		expect(response.body.errors).toBeUndefined();
		expect(response.body.data).toEqual({ verifyEmail: true });
	};

	const getVerificationToken = async (email: string): Promise<{ user: User; token: EmailVerificationToken }> => {
		const db = em.fork();
		const user = await db.findOneOrFail(User, { email });
		const token = await db.findOneOrFail(EmailVerificationToken, { user: { id: user.id } });
		return { user, token };
	};

	const getPasswordResetToken = async (email: string): Promise<{ user: User; token: PasswordResetToken }> => {
		const db = em.fork();
		const user = await db.findOneOrFail(User, { email });
		const token = await db.findOneOrFail(PasswordResetToken, { user: { id: user.id } });
		return { user, token };
	};

	const waitForRefreshTokenEntity = async (email: string): Promise<RefreshToken | null> => {
		for (let attempt = 0; attempt < 20; attempt++) {
			const refreshTokenEntity = await em.fork().findOne(RefreshToken, { user: { email } });
			if (refreshTokenEntity) {
				return refreshTokenEntity;
			}

			await new Promise(resolve => setTimeout(resolve, 25));
		}

		return null;
	};

	beforeAll(async () => {
		app = await createTestApp();
		em = app.get(EntityManager);
		redisService = app.get(RedisService);
		loginAttemptService = app.get(LoginAttemptService);
		resetPasswordAttemptService = app.get(ResetPasswordAttemptService);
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

	describe('register', () => {
		it('should return validation errors for invalid registration data', async () => {
			const response = await graphqlRequest(registerMutation, {
				data: {
					userName: 'a',
					email: 'invalid-email',
					password: 'short',
				},
			});

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('error.validationFailed'),
				validationErrors: {
					userName: i18n.t('auth.error.userNameOutOfRange', { args: { minLength: 2, maxLength: 30 } }),
					email: i18n.t('auth.error.emailInvalid'),
					password: i18n.t('auth.error.passwordMinLength', { args: { minLength: 8 } }),
				},
			});

			expect(await em.fork().count(User, {})).toBe(0);
		});

		it('should register a new user and persist email verification token', async () => {
			const payload = await registerUser();

			const db = em.fork();
			const user = await db.findOneOrFail(User, { email: payload.email });
			expect(user.userName).toBe(payload.userName);
			expect(user.emailVerified).toBe(false);
			expect(user.passwordHash).not.toBe(payload.password);
			expect(await AuthUtil.verifyPassword(user.passwordHash, payload.password)).toBe(true);
			expect(payload.userId).toBe(user.getHashedId());

			const verificationToken = await db.findOne(EmailVerificationToken, { user: { id: user.id } });
			expect(verificationToken).not.toBeNull();
			expect(verificationToken?.token).toEqual(expect.any(String));
			expect(verificationToken?.expiresAt.getTime()).toBeGreaterThan(Date.now());
		});

		it('should return email error when email is already used', async () => {
			const payload = await registerUser();

			const response = await graphqlRequest(registerMutation, {
				data: createRegisterPayload({ userName: 'AnotherUser123', email: payload.email }),
			});

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual(expect.objectContaining({
				statusCode: 400,
				errorMessage: i18n.t('error.validationFailed'),
				validationErrors: expect.objectContaining({
					email: i18n.t('auth.error.emailInUse'),
				}),
			}));
		});

		it('should return user name error when user name is already used', async () => {
			const payload = await registerUser();

			const response = await graphqlRequest(registerMutation, {
				data: createRegisterPayload({ userName: payload.userName, email: 'another.user@example.com' }),
			});

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual(expect.objectContaining({
				statusCode: 400,
				errorMessage: i18n.t('error.validationFailed'),
				validationErrors: expect.objectContaining({
					userName: i18n.t('auth.error.userNameInUse'),
				}),
			}));
		});
	});

	describe('login', () => {
		it('should return accessDenied for invalid credentials and increment login attempts', async () => {
			const payload = await registerUser();
			const ipAddress = '203.0.113.10';

			const response = await graphqlRequest(
				loginMutation,
				{ data: { email: payload.email, password: 'WrongPassword1!' } },
				{ ipAddress },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('error.accessDenied'),
			});

			expect(await loginAttemptService.getEmailIpAttempts(payload.email, ipAddress)).toBe(1);
			expect(await loginAttemptService.getIpAttempts(ipAddress)).toBe(1);
		});

		it('should reject authenticated app access for an unverified account', async () => {
			const payload = await registerUser();
			const { accessToken } = await loginUser(payload.email, payload.password);

			const response = await graphqlRequest(getMeQuery, undefined, { token: accessToken });

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('auth.error.emailNotVerified'),
			});
		});

		it('should login successfully, reset email-ip attempts and persist a refresh token', async () => {
			const payload = await registerUser();
			const ipAddress = '203.0.113.11';
			await verifyUserEmail(payload.email);

			await graphqlRequest(
				loginMutation,
				{ data: { email: payload.email, password: 'WrongPassword1!' } },
				{ ipAddress },
			);

			const tokens = await loginUser(payload.email, payload.password, { ipAddress });

			expect(tokens.accessToken).not.toBe(tokens.refreshToken);
			expect(await loginAttemptService.getEmailIpAttempts(payload.email, ipAddress)).toBe(0);
			expect(await loginAttemptService.getIpAttempts(ipAddress)).toBe(1);

			const refreshTokenEntity = await waitForRefreshTokenEntity(payload.email);
			expect(refreshTokenEntity).not.toBeNull();
			expect(await AuthUtil.verifyPassword(refreshTokenEntity!.tokenHash, tokens.refreshToken)).toBe(true);
			expect(refreshTokenEntity!.expiresAt.getTime()).toBeGreaterThan(Date.now());
		});

		it('should block login after too many failed attempts for the same email and ip', async () => {
			const payload = await registerUser();
			await verifyUserEmail(payload.email);
			const ipAddress = '203.0.113.12';

			for (let attempt = 0; attempt < 10; attempt++) {
				const response = await graphqlRequest(
					loginMutation,
					{ data: { email: payload.email, password: 'WrongPassword1!' } },
					{ ipAddress },
				);

				expect(getGraphqlErrorExtensions(response)).toEqual({
					statusCode: 401,
					errorMessage: i18n.t('error.accessDenied'),
				});
			}

			const blockedResponse = await graphqlRequest(
				loginMutation,
				{ data: { email: payload.email, password: payload.password } },
				{ ipAddress },
			);

			expect(blockedResponse.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(blockedResponse)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('auth.error.tooManyLoginAttempts', { args: { count: 720 } }),
			});
		});
	});

	describe('token lifecycle', () => {
		it('should return new tokens and rotate refresh token on success', async () => {
			const payload = await registerUser();
			await verifyUserEmail(payload.email);
			const { refreshToken: originalRefreshToken } = await loginUser(payload.email, payload.password);

			const response = await graphqlRequest(refreshTokenMutation, {
				data: { refreshToken: originalRefreshToken },
			});

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data.refreshToken).toEqual({
				accessToken: expect.any(String),
				refreshToken: expect.any(String),
			});
			expect(response.body.data.refreshToken.refreshToken).not.toBe(originalRefreshToken);

			const db = em.fork();
			const user = await db.findOneOrFail(User, { email: payload.email });
			const storedToken = await db.findOneOrFail(RefreshToken, { user: { id: user.id } });
			expect(await AuthUtil.verifyPassword(storedToken.tokenHash, response.body.data.refreshToken.refreshToken)).toBe(true);
		});

		it('should reject an invalid refresh token', async () => {
			const response = await graphqlRequest(refreshTokenMutation, {
				data: { refreshToken: 'totally.invalid.token' },
			});

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('auth.error.invalidRefreshToken'),
			});
		});

		it('should logout successfully and remove the refresh token from db', async () => {
			const payload = await registerUser();
			await verifyUserEmail(payload.email);
			const { refreshToken } = await loginUser(payload.email, payload.password);

			const response = await graphqlRequest(logoutMutation, {
				data: { refreshToken },
			});

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ logout: true });

			const db = em.fork();
			const user = await db.findOneOrFail(User, { email: payload.email });
			expect(await db.findOne(RefreshToken, { user: { id: user.id } })).toBeNull();
		});

		it('should keep logout idempotent for an already revoked token', async () => {
			const payload = await registerUser();
			await verifyUserEmail(payload.email);
			const { refreshToken } = await loginUser(payload.email, payload.password);

			await graphqlRequest(logoutMutation, { data: { refreshToken } });

			const response = await graphqlRequest(logoutMutation, { data: { refreshToken } });

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ logout: true });
		});
	});

	describe('authenticated queries and mutations', () => {
		it('should return accessDenied for getMe without a token', async () => {
			const response = await graphqlRequest(getMeQuery);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('error.accessDenied'),
			});
		});

		it('should return the authenticated user from getMe', async () => {
			const payload = await registerUser();
			await verifyUserEmail(payload.email);
			const { accessToken } = await loginUser(payload.email, payload.password);

			const response = await graphqlRequest(getMeQuery, undefined, { token: accessToken });

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({
				getMe: {
					id: payload.userId,
					userName: payload.userName,
					emailVerified: true,
				},
			});
		});

		it('should return accessDenied for resendVerificationEmail without a token', async () => {
			const response = await graphqlRequest(resendVerificationEmailMutation);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('error.accessDenied'),
			});
		});

		it('should resend verification email for an authenticated unverified account', async () => {
			const payload = await registerUser();
			const { accessToken } = await loginUser(payload.email, payload.password);

			const response = await graphqlRequest(resendVerificationEmailMutation, undefined, { token: accessToken });

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ resendVerificationEmail: true });
		});
	});

	describe('email verification flows', () => {
		it('should return an error when verifyEmail is called without required values', async () => {
			const response = await graphqlRequest(verifyEmailMutation);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('auth.error.noInformationsToConfirmEmail'),
			});
		});

		it('should verify email, set emailVerified and remove the verification token', async () => {
			const payload = await registerUser();
			const { user, token } = await getVerificationToken(payload.email);

			const response = await graphqlRequest(verifyEmailMutation, {
				userId: user.getHashedId(),
				token: token.token,
			});

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ verifyEmail: true });

			const db = em.fork();
			const freshUser = await db.findOneOrFail(User, { id: user.id });
			expect(freshUser.emailVerified).toBe(true);
			expect(await db.findOne(EmailVerificationToken, { user: { id: user.id } })).toBeNull();
		});

		it('should delete an unverified account when the verification token is expired', async () => {
			const payload = await registerUser();
			const { user, token } = await getVerificationToken(payload.email);

			const db = em.fork();
			const managedToken = await db.findOneOrFail(EmailVerificationToken, { id: token.id });
			managedToken.expiresAt = new Date(Date.now() - 1000);
			await db.flush();

			const response = await graphqlRequest(deleteUnverifiedAccountMutation, {
				userId: user.getHashedId(),
				token: token.token,
			});

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ deleteUnverifiedAccount: true });
			expect(await em.fork().findOne(User, { id: user.id })).toBeNull();
		});
	});

	describe('password reset flows', () => {
		it('should create a password reset token for an existing user', async () => {
			const payload = await registerUser();

			const response = await graphqlRequest(forgottenPasswordMutation, {
				data: { email: payload.email },
			});

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ forgottenPassword: true });

			const { token } = await getPasswordResetToken(payload.email);
			expect(token.token).toEqual(expect.any(String));
			expect(token.expiresAt.getTime()).toBeGreaterThan(Date.now());
		});

		it('should return validation errors for resetPassword when values are blank', async () => {
			const response = await graphqlRequest(
				resetPasswordMutation,
				{
					data: {
						token: '',
						userId: '',
						email: 'invalid-email',
						newPassword: 'short',
					},
				},
				{ ipAddress: '203.0.113.20' },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('error.validationFailed'),
				validationErrors: {
					general: i18n.t('auth.error.noInformationsToResetPassword'),
					email: i18n.t('auth.error.emailInvalid'),
					newPassword: i18n.t('auth.error.passwordMinLength', { args: { minLength: 8 } }),
				},
			});
		});

		it('should reset the password, remove the reset token and clear email-ip login attempts for the caller ip', async () => {
			const payload = await registerUser();
			const ipAddress = '203.0.113.21';
			await verifyUserEmail(payload.email);

			await graphqlRequest(forgottenPasswordMutation, {
				data: { email: payload.email },
			});

			await graphqlRequest(
				loginMutation,
				{ data: { email: payload.email, password: 'WrongPassword1!' } },
				{ ipAddress },
			);
			expect(await loginAttemptService.getEmailIpAttempts(payload.email, ipAddress)).toBe(1);

			const { user, token } = await getPasswordResetToken(payload.email);
			const response = await graphqlRequest(
				resetPasswordMutation,
				{
					data: {
						token: token.token,
						userId: user.getHashedId(),
						email: payload.email,
						newPassword: 'BrandNew1!',
					},
				},
				{ ipAddress },
			);

			expect(response.body.errors).toBeUndefined();
			expect(response.body.data).toEqual({ resetPassword: true });
			expect(await em.fork().findOne(PasswordResetToken, { user: { id: user.id } })).toBeNull();
			expect(await loginAttemptService.getEmailIpAttempts(payload.email, ipAddress)).toBe(0);

			const failedLoginResponse = await graphqlRequest(
				loginMutation,
				{ data: { email: payload.email, password: payload.password } },
				{ ipAddress },
			);
			expect(getGraphqlErrorExtensions(failedLoginResponse)).toEqual({
				statusCode: 401,
				errorMessage: i18n.t('error.accessDenied'),
			});

			const tokens = await loginUser(payload.email, 'BrandNew1!', { ipAddress });
			expect(tokens.accessToken).toEqual(expect.any(String));
		});

		it('should record a failed reset password attempt for an invalid reset link', async () => {
			const payload = await registerUser();
			const ipAddress = '203.0.113.22';

			const response = await graphqlRequest(
				resetPasswordMutation,
				{
					data: {
						token: 'wrong-token',
						userId: payload.userId,
						email: payload.email,
						newPassword: 'BrandNew1!',
					},
				},
				{ ipAddress },
			);

			expect(response.body.data).toBeNull();
			expect(getGraphqlErrorExtensions(response)).toEqual({
				statusCode: 400,
				errorMessage: i18n.t('error.validationFailed'),
				validationErrors: {
					general: i18n.t('auth.error.invalidResetPasswordLink'),
				},
			});
			expect(await resetPasswordAttemptService.getAttempts(ipAddress)).toBe(1);
		});
	});
});