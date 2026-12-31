<template>
  <div class="demo-page">
    <header class="demo-header">
      <h1>Vue 3 + Element Plus 虚拟滚动分页异步选择框演示</h1>
      <p>
        基于 <code>el-select-v2</code> 虚拟列表与 <code>shallowRef</code> 封装，支持 10w+ 数据流畅渲染、触底分页加载、防抖异步查询、竞态保护及跨页回显。
      </p>
    </header>

    <main class="demo-grid">
      <section class="demo-cards">
        <!-- 场景一：基础单选 -->
        <el-card shadow="never" class="demo-card">
          <template #header>
            <div class="card-header">
              <span>1. 基础单选（异步搜索 + 滚动分页）</span>
              <div class="card-actions">
                <el-switch
                  v-model="simulateError"
                  inline-prompt
                  active-text="模拟异常"
                  inactive-text="正常请求"
                />
              </div>
            </div>
          </template>
          <p class="card-desc">
            支持输入姓名、工号（如 <code>EMP102</code>）或部门（如 <code>前端</code>）进行异步搜索，下拉到底部自动加载下一页。
          </p>
          <PaginatedSelect
            v-model="singleValue"
            :fetch-method="handleFetchWithErrorSwitch"
            :page-size="12"
            placeholder="请选择人员（支持关键词搜索或滚动加载）"
            @change="handleSingleChange"
            @request-log="appendLog('基础单选', $event)"
          />
          <div class="selected-preview">
            当前选中值：<code>{{ singleValue ?? '未选择' }}</code>
            <span v-if="singleSelectedObj">（{{ singleSelectedObj.name }} - {{ singleSelectedObj.department }}）</span>
          </div>
        </el-card>

        <!-- 场景二：多选模式 -->
        <el-card shadow="never" class="demo-card">
          <template #header>
            <div class="card-header">
              <span>2. 多选模式（折叠标签 + 保留搜索词）</span>
            </div>
          </template>
          <p class="card-desc">
            多选模式下默认开启 <code>reserve-keyword</code>，连续筛选多个成员时无需重复输入关键词。
          </p>
          <PaginatedSelect
            v-model="multipleValues"
            :fetch-method="fetchUserPage"
            :page-size="10"
            multiple
            collapse-tags
            collapse-tags-tooltip
            placeholder="请选择多个成员"
            @request-log="appendLog('多选模式', $event)"
          />
          <div class="selected-preview">
            已选 ID 列表：<code>{{ multipleValues.length ? multipleValues.join(', ') : '未选择' }}</code>
          </div>
        </el-card>

        <!-- 场景三：跨页编辑回显 -->
        <el-card shadow="never" class="demo-card">
          <template #header>
            <div class="card-header">
              <span>3. 编辑态跨页回显（第 4 页数据）</span>
              <el-button size="small" @click="resetEchoValue">重置为第 4 页示例数据</el-button>
            </div>
          </template>
          <p class="card-desc">
            初始绑定值为 <code>ID = 45</code>（位于第 4 页），通过 <code>initialOptions</code> 注入初始对象，未展开加载第 4 页前也可正确显示名称。
          </p>
          <PaginatedSelect
            v-model="echoValue"
            :fetch-method="fetchUserPage"
            :initial-options="echoInitialOptions"
            :page-size="12"
            placeholder="编辑回显示例"
            @request-log="appendLog('跨页回显', $event)"
          />
          <div class="selected-preview">
            当前绑定 ID：<code>{{ echoValue ?? '未选择' }}</code>
          </div>
        </el-card>

        <!-- 场景四：自定义选项模板 -->
        <el-card shadow="never" class="demo-card">
          <template #header>
            <div class="card-header">
              <span>4. 自定义选项插槽（展示部门与岗位）</span>
            </div>
          </template>
          <p class="card-desc">
            通过具名插槽 <code>#option="{ item }"</code> 自定义下拉选项的富文本布局。
          </p>
          <PaginatedSelect
            v-model="customValue"
            :fetch-method="fetchUserPage"
            :page-size="12"
            placeholder="搜索并选择负责人"
            @request-log="appendLog('自定义模板', $event)"
          >
            <template #option="{ item }">
              <div class="custom-option">
                <span class="custom-option__name">{{ item.shortName }}</span>
                <span class="custom-option__meta">
                  <el-tag size="small" type="info" effect="plain">{{ item.employeeNo }}</el-tag>
                  <el-tag size="small" effect="light">{{ item.department }}</el-tag>
                  <span class="custom-option__role">{{ item.role }}</span>
                </span>
              </div>
            </template>
          </PaginatedSelect>
          <div class="selected-preview">
            当前选中 ID：<code>{{ customValue ?? '未选择' }}</code>
          </div>
        </el-card>

        <!-- 场景五：10w+ 数据虚拟滚动压测 -->
        <el-card shadow="never" class="demo-card">
          <template #header>
            <div class="card-header">
              <span>5. 10w+ 数据虚拟滚动压测（100,000 条）</span>
              <el-tag type="success" size="small">Virtual List</el-tag>
            </div>
          </template>
          <p class="card-desc">
            数据源为 <code>100,000</code> 条记录，每页加载 <code>20,000</code> 条（支持在 10w 条中关键词异步检索与高速滚动），仅渲染可视区 DOM 节点。
          </p>
          <PaginatedSelect
            v-model="largeValue"
            :fetch-method="handleFetchLargeDataset"
            :page-size="20000"
            placeholder="点击展开体验 10w 条数据虚拟滚动"
            @request-log="appendLog('10w+ 压测', $event)"
          />
          <div class="selected-preview">
            当前选中 ID：<code>{{ largeValue ?? '未选择' }}</code>
          </div>
        </el-card>
      </section>

      <!-- 右侧请求日志监控面板 -->
      <aside class="demo-logs">
        <el-card shadow="never" class="log-card">
          <template #header>
            <div class="card-header">
              <span>异步请求监控日志</span>
              <el-button size="small" text type="primary" @click="requestLogs = []">清空日志</el-button>
            </div>
          </template>
          <div v-if="requestLogs.length === 0" class="log-empty">
            暂无请求记录，请点击左侧任意选择框展开或输入关键词进行测试。
          </div>
          <ul v-else class="log-list">
            <li v-for="(log, idx) in requestLogs" :key="idx" :class="['log-item', `log-item--${log.type}`]">
              <div class="log-item__top">
                <span class="log-item__source">[{{ log.source }}]</span>
                <span class="log-item__time">{{ log.timestamp }}</span>
              </div>
              <div class="log-item__body">
                <template v-if="log.type === 'start'">
                  发起请求：第 {{ log.page }} 页，关键词 "{{ log.keyword || '空' }}"（{{ log.append ? '追加' : '重置' }}）
                </template>
                <template v-else-if="log.type === 'success'">
                  请求成功：返回 {{ log.count }} 条，总计 {{ log.total }} 条，{{ log.hasMore ? '仍有下一页' : '已无更多' }}
                </template>
                <template v-else>
                  请求失败：{{ log.message }}
                </template>
              </div>
            </li>
          </ul>
        </el-card>
      </aside>
    </main>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import PaginatedSelect from './components/PaginatedSelect.vue'
import { fetchUserPage, getMockUserById } from './api/mockUsers'

const simulateError = ref(false)
const singleValue = ref(null)
const singleSelectedObj = ref(null)
const multipleValues = ref([])
const customValue = ref(null)
const largeValue = ref(null)

// 预设第 4 页的一条数据（ID=45）作为编辑回显初始值
const defaultEchoUser = getMockUserById(45)
const echoValue = ref(defaultEchoUser ? defaultEchoUser.id : null)
const echoInitialOptions = ref(defaultEchoUser ? [defaultEchoUser] : [])

const requestLogs = ref([])

/**
 * 包装模拟接口，支持通过开关模拟网络请求异常
 * @param {Object} params 分页查询参数
 * @returns {Promise<Object>} 分页响应数据
 */
function handleFetchWithErrorSwitch(params) {
  return fetchUserPage({
    ...params,
    simulateError: simulateError.value
  })
}

/**
 * 10w+ 数据集分页查询包装函数
 * @param {Object} params 分页查询参数
 * @returns {Promise<Object>} 分页响应数据
 */
function handleFetchLargeDataset(params) {
  return fetchUserPage({
    ...params,
    useLargeDataset: true
  })
}

/**
 * 基础单选变更回调
 * @param {number|null} val 选中值
 * @param {Object|null} obj 选中的完整对象
 */
function handleSingleChange(val, obj) {
  singleSelectedObj.value = obj
}

/**
 * 重置跨页回显场景的绑定值
 */
function resetEchoValue() {
  if (defaultEchoUser) {
    echoValue.value = defaultEchoUser.id
    echoInitialOptions.value = [defaultEchoUser]
  }
}

/**
 * 记录组件触发的异步请求日志，保留最近 30 条
 * @param {string} source 触发场景名称
 * @param {Object} log 请求日志详情
 */
function appendLog(source, log) {
  requestLogs.value.unshift({
    source,
    ...log
  })
  if (requestLogs.value.length > 30) {
    requestLogs.value.length = 30
  }
}
</script>

<style scoped>
.demo-page {
  max-width: 1240px;
  margin: 0 auto;
  padding: 28px 20px 48px;
}

.demo-header {
  margin-bottom: 24px;
}

.demo-header h1 {
  margin: 0 0 8px;
  font-size: 24px;
  font-weight: 600;
  color: #1f2937;
}

.demo-header p {
  margin: 0;
  font-size: 14px;
  color: #606266;
}

.demo-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 20px;
  align-items: start;
}

.demo-cards {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
  font-size: 15px;
}

.card-desc {
  margin: 0 0 12px;
  font-size: 13px;
  color: #606266;
  line-height: 1.6;
}

.selected-preview {
  margin-top: 12px;
  font-size: 13px;
  color: #606266;
}

.selected-preview code,
.card-desc code,
.demo-header code {
  padding: 2px 6px;
  border-radius: 4px;
  background-color: #f0f2f5;
  color: #303133;
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
}

.custom-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.custom-option__name {
  font-weight: 500;
  color: #303133;
}

.custom-option__meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.custom-option__role {
  font-size: 12px;
  color: #909399;
}

.log-card {
  position: sticky;
  top: 20px;
}

.log-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: #909399;
}

.log-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 580px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.log-item {
  padding: 8px 10px;
  border-radius: 6px;
  background-color: #f8fafc;
  border-left: 3px solid #909399;
  font-size: 12px;
  line-height: 1.5;
}

.log-item--start {
  border-left-color: #409eff;
}

.log-item--success {
  border-left-color: #67c23a;
}

.log-item--error {
  border-left-color: #f56c6c;
  background-color: #fef0f0;
}

.log-item__top {
  display: flex;
  justify-content: space-between;
  color: #909399;
  margin-bottom: 2px;
}

.log-item__source {
  font-weight: 600;
  color: #303133;
}

@media (max-width: 960px) {
  .demo-grid {
    grid-template-columns: 1fr;
  }

  .log-card {
    position: static;
  }
}
</style>
