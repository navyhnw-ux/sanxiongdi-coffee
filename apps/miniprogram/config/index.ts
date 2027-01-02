import { defineConfig, type UserConfigExport } from "@tarojs/cli";
import TsconfigPathsPlugin from "tsconfig-paths-webpack-plugin";
import devConfig from "./dev";
import prodConfig from "./prod";

function resolveApiBaseUrl(): string {
  const configured = process.env.TARO_APP_API_BASE?.trim();
  const development = process.env.NODE_ENV === "development";
  const raw = configured || (development ? "http://127.0.0.1:3847" : "");

  if (!raw) {
    throw new Error(
      "TARO_APP_API_BASE is required for production builds. Set it to the HTTPS URL of the deployed Three Brothers Coffee API.",
    );
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TARO_APP_API_BASE must be a valid absolute URL.");
  }

  if (url.username || url.password) {
    throw new Error("TARO_APP_API_BASE must not contain embedded credentials.");
  }

  const localH5Preview =
    process.env.TARO_ENV === "h5" &&
    url.protocol === "http:" &&
    (url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]");

  if (url.protocol !== "https:" && !localH5Preview) {
    throw new Error(
      "TARO_APP_API_BASE must use HTTPS. Only a local H5 preview may use an HTTP localhost URL; WeChat builds always require HTTPS.",
    );
  }

  return url.toString().replace(/\/$/, "");
}

export default defineConfig<"webpack5">(async (merge) => {
  const apiBaseUrl = resolveApiBaseUrl();
  const isDevelopment = process.env.NODE_ENV === "development";
  const useLocalProxy =
    isDevelopment && process.env.TARO_ENV === "h5" && apiBaseUrl.startsWith("http://");
  const baseConfig: UserConfigExport<"webpack5"> = {
    projectName: "sanxiongdi-miniprogram",
    date: "2026-12-01",
    designWidth: 750,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2,
    },
    sourceRoot: "src",
    outputRoot: "dist",
    plugins: [],
    cache: {
      enable: false,
    },
    defineConstants: {
      TARO_APP_STAFF_WECHAT: JSON.stringify(process.env.TARO_ENV === "weapp" && process.env.TARO_APP_STAFF_WECHAT === "1"),
      TARO_APP_LOCAL_PREVIEW_LOGIN: JSON.stringify(
        process.env.TARO_ENV === "h5" && apiBaseUrl.startsWith("http://"),
      ),
      TARO_APP_API_BASE: JSON.stringify(useLocalProxy ? "" : apiBaseUrl),
    },
    copy: {
      patterns: [{ from: "src/assets/mp", to: "dist/assets/mp" }],
      options: {},
    },
    framework: "react",
    compiler: "webpack5",
    mini: {
      postcss: {
        pxtransform: { enable: true, config: {} },
        cssModules: { enable: false, config: { namingPattern: "module", generateScopedName: "[name]__[local]___[hash:base64:5]" } },
      },
      webpackChain(chain) {
        chain.resolve.plugin("tsconfig-paths").use(TsconfigPathsPlugin);
      },
    },
    h5: {
      ...(useLocalProxy && {
        devServer: {
          host: "127.0.0.1",
          port: 10086,
          proxy: { "/api/mp/v1": { target: apiBaseUrl }, "/api/mp/staff/v1": { target: apiBaseUrl } },
        },
      }),
      publicPath: "/",
      staticDirectory: "static",
      router: {
        mode: "hash",
      },
      output: {
        filename: "js/[name].[hash:8].js",
        chunkFilename: "js/[name].[chunkhash:8].js",
      },
      miniCssExtractPluginOption: {
        ignoreOrder: true,
        filename: "css/[name].[hash].css",
        chunkFilename: "css/[name].[chunkhash].css",
      },
      postcss: {
        autoprefixer: { enable: true, config: {} },
        cssModules: { enable: false, config: { namingPattern: "module", generateScopedName: "[name]__[local]___[hash:base64:5]" } },
      },
      webpackChain(chain) {
        chain.resolve.plugin("tsconfig-paths").use(TsconfigPathsPlugin);
      },
    },
  };

  if (isDevelopment) {
    return merge({}, baseConfig, devConfig);
  }
  return merge({}, baseConfig, prodConfig);
});

