// 错误码 → 中文文案唯一映射表
// 服务端错误码（ASD 1.6 枚举）与客户端本地错误码统一在此映射，前端不散落硬编码文案

import type { ClientError } from '../ipc/client';

/** 服务端错误码 + 客户端本地错误码的统一文案映射 */
export const ERROR_MESSAGES: Record<string, string> = {
  // 服务端错误码
  VALIDATION_FAILED: '参数校验失败',
  UNAUTHORIZED: '登录已失效，请重新登录',
  FORBIDDEN: '没有权限执行此操作',
  NOT_FOUND: '对象不存在或无权访问',
  CONFLICT_VERSION: '内容已被其他设备修改',
  NOTEBOOK_NOT_EMPTY: '笔记本内还有内容，请先移动或删除',
  EMAIL_TAKEN: '该邮箱已被注册',
  USERNAME_TAKEN: '该用户名已被使用',
  RATE_LIMITED: '操作过于频繁，请稍后再试',
  CAPTCHA_REQUIRED: '需要输入图形验证码',
  TOTP_REQUIRED: '需要输入双重验证动态码',
  TOTP_INVALID: '动态码错误',
  TOTP_RECOVERY_INVALID: '恢复码错误或已使用',
  TOTP_ALREADY_ENABLED: '双重验证已启用',
  TOTP_NOT_ENABLED: '双重验证尚未启用',
  REGISTER_DISABLED: '注册已关闭，请联系管理员',
  SHARE_EXPIRED: '分享链接已失效',
  SHARE_PASSWORD_REQUIRED: '该分享需要密码访问',
  SHARE_PASSWORD_WRONG: '访问密码错误',
  QUOTA_EXCEEDED: '存储空间不足',
  FILE_TOO_LARGE: '文件超过大小限制',
  FILE_TYPE_REJECTED: '文件类型不被允许',
  MAIL_NOT_CONFIGURED: '邮件服务未配置，请联系管理员',
  MAIL_SEND_FAILED: '邮件发送失败',
  NOT_IMPLEMENTED: '该功能将在二期提供',
  INTERNAL: '服务器内部错误',

  // 客户端本地错误码
  SERVER_NOT_CONFIGURED: '请先配置服务器地址',
  NETWORK_OFFLINE: '网络不可达，请检查网络连接或服务器地址',
  STORAGE: '本地存储错误',
  AUTH: '认证失败',
  CONFLICT: '数据冲突',
};

/** 将 IPC 错误对象映射为可展示文案；未知错误码回退显示 message */
export function errorText(err: ClientError): string {
  if (err.code && ERROR_MESSAGES[err.code]) {
    return ERROR_MESSAGES[err.code];
  }
  return err.message || '未知错误';
}