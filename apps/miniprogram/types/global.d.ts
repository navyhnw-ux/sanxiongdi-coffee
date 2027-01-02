/// <reference types="@tarojs/taro" />

declare module "*.png";
declare module "*.css";

declare const TARO_APP_API_BASE: string;
declare const TARO_APP_LOCAL_PREVIEW_LOGIN: boolean;
declare const TARO_APP_STAFF_WECHAT: boolean;

declare namespace NodeJS {
  interface ProcessEnv {
    NODE_ENV: "development" | "production";
    TARO_ENV: "weapp" | "h5" | "swan" | "alipay" | "rn" | "tt" | "qq" | "jd";
    TARO_APP_API_BASE?: string;
  }
}
