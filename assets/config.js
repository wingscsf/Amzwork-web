// 前台配置：只能放公开信息。这里的钥匙是公开钥匙，数据权限由 Supabase 门禁控制。
window.APP = {
  name: '关键词作战室',
  supabaseUrl: 'https://ffxvisnknqsiwpoeywqx.supabase.co',
  supabaseKey: 'sb_publishable_YF8pZgmMx23oGH2J_1j8Mw_QtXrbl84',
  bucket: 'report-inbox',
  reportHosts: ['https://csf-tools-123.oss-cn-hongkong.aliyuncs.com'],   // 报告允许从哪里取；以后换桶时在这里加上新地址
  maxFileMB: 20,
};
