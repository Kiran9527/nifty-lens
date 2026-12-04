import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NIFTY_RUNTIME==='sites'?{typescript:{tsconfigPath:'tsconfig.sites.json'}}:{}),
  async redirects(){return [{source:'/signin-with-chatgpt',destination:'/login',permanent:false}];},
};

export default nextConfig;
