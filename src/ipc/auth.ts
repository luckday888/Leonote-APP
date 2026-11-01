// 认证相关 IPC 封装：登录/注册/登出/找回密码/验证码/服务器配置
import { call } from './client';
import type { SessionInfo, UserBrief } from './session';

export type { SessionInfo, UserBrief };

/** 登录参数 */
export interface LoginParams {
  email: string;
  password: string;
  captcha_id?: string;
  captcha_code?: string;
}

/** 注册参数 */
export interface RegisterParams {
  email: string;
  username: string;
  password: string;
}

/** 验证码数据 */
export interface CaptchaData {
  captcha_id: string;
  image_base64: string;
}

/** 登录 */
export function login(params: LoginParams): Promise<SessionInfo> {
  return call<SessionInfo>('login', { req: params });
}

/** 注册 */
export function register(params: RegisterParams): Promise<SessionInfo> {
  return call<SessionInfo>('register', { req: params });
}

/** 登出 */
export function logout(): Promise<SessionInfo> {
  return call<SessionInfo>('logout');
}

/** 找回密码（统一成功文案，不泄露账号是否存在） */
export function forgotPassword(email: string): Promise<void> {
  return call<void>('forgot_password', { req: { email } });
}

/** 获取图形验证码 */
export function getCaptcha(): Promise<CaptchaData> {
  return call<CaptchaData>('get_captcha');
}

/** 检查服务器连通性（/readyz） */
export function checkServer(): Promise<boolean> {
  return call<boolean>('check_server');
}