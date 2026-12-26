-- 平台 LOGO 统一存 fileId（与产品主图/成品图等一致），不再存上传时返回的绝对 URL
-- （旧 URL 为 http://<SERVER_BASE_URL>/api/v1/public/files/<fileId>/preview，
--  生产上指向内网 .10:6520 / .30:6520，经 https 页面访问会因不可达/混合内容被浏览器拦截 → 破图）
-- 这里把历史 proxy URL 中的 fileId 提取出来；非该格式的值保持不变。
UPDATE platforms
SET logo = substring(logo from '/public/files/([0-9a-fA-F-]{36})/preview')
WHERE logo ~ '/public/files/[0-9a-fA-F-]{36}/preview';
