import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 감성 분석(onnxruntime-node)은 운영체제별 바이너리를 모두 담고 있어(약 290MB) Vercel 함수 한도(250MB)를 넘음
  // → Vercel(Linux x64)에서 쓰지 않는 바이너리와 브라우저용 런타임을 배포 묶음에서 제외
  outputFileTracingExcludes: {
    "/*": [
      "./node_modules/onnxruntime-node/bin/napi-v6/darwin/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/win32/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*cuda*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*tensorrt*",
      "./node_modules/onnxruntime-web/**/*",
      // 로컬에서 받아둔 모델 캐시가 배포 묶음에 섞이지 않도록 (배포 환경은 /tmp 에 받음)
      "./node_modules/@huggingface/transformers/.cache/**/*",
    ],
  },
  // transformers.js 는 onnxruntime-node 를 자체 require 로 불러와 자동 추적에서 빠짐 → 감성 분석을 쓰는 API 에 직접 포함
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/onnxruntime-node/package.json",
      "./node_modules/onnxruntime-node/dist/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*",
      "./node_modules/onnxruntime-common/**/*",
      // transformers.js 가 불러오는 이미지 라이브러리 sharp 의 Linux 바이너리 + 그 바이너리가 쓰는 libvips (자동 추적에서 빠짐)
      "./node_modules/@img/sharp-linux-x64/**/*",
      "./node_modules/@img/sharp-libvips-linux-x64/**/*",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
    ],
  },
};

export default nextConfig;
