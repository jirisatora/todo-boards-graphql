export class ResetPasswordResultDto {
    success: boolean;
    recordFailedAttempt?: boolean;

    generalError?: string;
    emailError?: string;
    newPasswordError?: string;
}