import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects(){return [{source:'/signin-with-chatgpt',destination:'/login',permanent:false}];},
};

export default nextConfig;
