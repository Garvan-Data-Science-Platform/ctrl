import { Email, RoleT } from '../../commonTypes'

// password type used to be 'Password', but we don't want to give validation errors
// on login, only generic invalid data (to meet OWASP guidelines)
export interface LoginRequest {
  email: Email
  password: string
}

export interface OTPLoginRequest {
  otp_token: string
  otp_code: string
}

export interface OIDCLoginRequest {
  code: string
  provider: string
  redirect_uri: string
}

export interface LoginSuccessResponse {
  token: string
  id: number
  role: RoleT
}

export interface LoginChallengeResponse {
  otp_token: string
}

export type LoginResponse = LoginSuccessResponse | LoginChallengeResponse
