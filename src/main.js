import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import './style.css'
import App from './App.vue'

/**
 * 初始化并挂载 Vue 3 应用实例
 */
function bootstrap() {
  const app = createApp(App)
  app.use(ElementPlus, {
    locale: zhCn
  })
  app.mount('#app')
}

bootstrap()
