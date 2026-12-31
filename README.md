# Vue 3 + Element Plus 虚拟滚动分页异步选择框组件（PaginatedSelect）

基于 Vue 3 与 Element Plus [`el-select-v2`](https://element-plus.org/zh-CN/component/select-v2.html) 封装的通用异步分页选择框组件，适用于中大型列表、十万级（10w+）数据渲染以及前后端联调场景。

## 核心特性

- **10w+ 虚拟滚动**：底层基于 `el-select-v2` 仅渲染可视区域 DOM 节点，结合 `shallowRef` 与持久化 `Set` 查重，避免深层响应式代理与全量 DOM 卡顿。
- **下拉触底分页**：监听原生 `@end-reached` 事件自动加载下一页，追加数据后自动定位到新页首条，不置顶。
- **防抖异步查询**：内置输入防抖（默认 `300ms`），关键词变化时自动重置页码至第 `1` 页。
- **竞态请求保护**：通过自增请求序号丢弃过期响应，防止快速输入时旧请求覆盖新结果。
- **跨页编辑回显**：内置已选缓存并支持 `initialOptions`，解决选中项不在第 1 页时标签退化为纯 ID 的问题。
- **防滚动穿透与失败重试**：下拉面板内滚轮事件不会穿透滚动外层页面；接口异常时底部支持点击重试。

---

## 一、前后端接口对接规范

组件通过 `fetchMethod` 属性与后端接口解耦，前后端联调只需遵循以下入参、出参及异常约定。

### 1. 前端传入 `fetchMethod` 的参数格式

组件每次触发查询或翻页时，会调用 `fetchMethod(params)`，传入如下对象：

| 参数名 | 类型 | 说明 | 示例 |
| --- | --- | --- | --- |
| `keyword` | `string` | 搜索关键词（首次展开或清空时为 `""`） | `"前端"` |
| `page` | `number` | 请求页码，**从 `1` 开始** | `1` |
| `pageSize` | `number` | 每页条数（对应组件 `pageSize` prop） | `20` |

### 2. `fetchMethod` 需返回的数据格式（Promise）

`fetchMethod` 必须返回一个 `Promise`，resolve 如下结构的对象：

```json
{
  "list": [
    {
      "id": 101,
      "name": "张三 (EMP1101)",
      "disabled": false
    }
  ],
  "total": 128,
  "hasMore": true
}
```

| 字段名 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `list` | `Array<Object>` | 是 | 当前页选项对象数组，字段名可通过 `valueKey`、`labelKey`、`disabledKey` 自定义 |
| `total` | `number` | 否 | 匹配条件的总记录数，用于底部进度展示及辅助判断是否有下一页 |
| `hasMore` | `boolean` | 否 | 是否还有下一页；若未返回 `hasMore`，组件按 `page * pageSize < total` 自动计算；若 `total` 也未返回，则按 `list.length >= pageSize` 兜底判断 |

> **后端接口字段不一致时的适配方式**：建议在前端 API 适配层做一次字段映射，无需后端改造已有接口格式。

### 3. 异常与重试约定

- 当接口请求失败（如 HTTP 非 2xx、网络超时或业务码非成功）时，请在 `fetchMethod` 中 **`throw new Error('错误提示')`**（或返回 rejected Promise）。
- 组件会自动捕获错误并在下拉底部展示错误信息及**「点击重试」**按钮，用户点击后将按原页码与关键词重新发起请求。

---

## 二、前端接入示例

### 1. 对接真实后端接口（适配器写法）

假设后端接口为 `GET /api/users/page`，参数名为 `searchKey`、`pageNum`、`size`，返回格式为 `{ code: 0, data: { records: [], totalCount: 100 } }`：

```js
// src/api/user.js
import request from '@/utils/request'

/**
 * 适配 PaginatedSelect 的用户分页查询接口
 * @param {{ keyword: string, page: number, pageSize: number }} params 组件标准分页参数
 * @returns {Promise<{ list: Array<Object>, total: number, hasMore: boolean }>}
 */
export async function fetchUserOptions({ keyword, page, pageSize }) {
  const res = await request.get('/api/users/page', {
    params: {
      searchKey: keyword,
      pageNum: page,
      size: pageSize
    }
  })

  if (res.code !== 0) {
    throw new Error(res.message || '用户列表加载失败')
  }

  const list = res.data.records || []
  const total = res.data.totalCount ?? 0
  return {
    list,
    total,
    hasMore: page * pageSize < total
  }
}
```

### 2. 基础单选与多选

```vue
<template>
  <!-- 单选示例：自定义接口主键与展示字段 -->
  <PaginatedSelect
    v-model="ownerId"
    :fetch-method="fetchUserOptions"
    value-key="userId"
    label-key="realName"
    :page-size="20"
    placeholder="请选择负责人"
    @change="handleOwnerChange"
  />

  <!-- 多选示例：折叠标签 + 保留搜索关键词 -->
  <PaginatedSelect
    v-model="memberIds"
    :fetch-method="fetchUserOptions"
    :page-size="20"
    multiple
    collapse-tags
    collapse-tags-tooltip
    placeholder="请选择项目成员"
  />
</template>

<script setup>
import { ref } from 'vue'
import PaginatedSelect from '@/components/PaginatedSelect.vue'
import { fetchUserOptions } from '@/api/user'

const ownerId = ref(null)
const memberIds = ref([])

function handleOwnerChange(val, selectedObj) {
  // selectedObj 为选中的完整对象（多选时为对象数组），可直接读取部门、工号等附加字段
  console.log('选中值:', val, '完整对象:', selectedObj)
}
</script>
```

### 3. 编辑表单跨页回显（重要）

在编辑页中，表单回显的 `id` 可能位于后端分页的第 5 页甚至第 100 页，组件首次打开只加载第 1 页，直接绑定 `v-model="45"` 会导致输入框显示原始数字 `45` 而非人名。

**对接方案**：后端在返回表单详情时，一并返回已选对象的摘要信息（至少包含 `valueKey` 和 `labelKey` 字段），前端通过 `initialOptions` 传入即可在未翻页时正常回显：

```vue
<template>
  <PaginatedSelect
    v-model="form.assigneeId"
    :fetch-method="fetchUserOptions"
    :initial-options="initialAssignees"
  />
</template>

<script setup>
import { ref } from 'vue'

const form = ref({
  assigneeId: 45
})

// 由详情接口返回的已选回显对象数组
const initialAssignees = ref([
  { id: 45, name: '李宇 (EMP1045)' }
])
</script>
```

### 4. 自定义下拉选项模板

通过具名插槽 `#option="{ item }"` 自定义渲染内容（注意不要超出 `itemHeight` 高度，默认 `34px`）：

```vue
<PaginatedSelect v-model="userId" :fetch-method="fetchUserOptions" :item-height="40">
  <template #option="{ item }">
    <div style="display: flex; justify-content: space-between; width: 100%;">
      <span>{{ item.name }}</span>
      <span style="color: #909399; font-size: 12px;">{{ item.department }}</span>
    </div>
  </template>
</PaginatedSelect>
```

### 5. 10w+ 大数据场景配置建议

- 建议后端开启关键词索引（如姓名/工号模糊检索），前端设置合适的 `pageSize`（如 `50` ~ `200`）和 `debounceDelay`（如 `300` ~ `500` ms），避免高频请求。
- 若存在单次返回上万条数据的场景，虚拟列表会自动仅渲染可视区节点，可通过 `dropdownHeight` 与 `itemHeight` 调整视口大小与行高。

---

## 三、组件 API 参考

### Props

| 参数 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `modelValue` | 绑定值（单选为标量，多选为数组） | `string \| number \| Array \| null` | `null` |
| `fetchMethod` | **必填**，异步分页请求函数 `({ keyword, page, pageSize }) => Promise` | `Function` | — |
| `pageSize` | 每页加载条数 | `number` | `12` |
| `debounceDelay` | 远程搜索防抖延迟（毫秒） | `number` | `300` |
| `valueKey` | 选项唯一值字段名 | `string` | `'id'` |
| `labelKey` | 选项展示文本字段名 | `string` | `'name'` |
| `disabledKey` | 选项禁用状态字段名 | `string` | `'disabled'` |
| `dropdownHeight` | 虚拟列表下拉容器高度（像素） | `number` | `274` |
| `itemHeight` | 虚拟列表单行选项高度（像素） | `number` | `34` |
| `multiple` | 是否开启多选 | `boolean` | `false` |
| `clearable` | 是否可清空 | `boolean` | `true` |
| `disabled` | 是否禁用组件 | `boolean` | `false` |
| `placeholder` | 输入框占位文本 | `string` | `'请输入关键词搜索或下拉选择'` |
| `collapseTags` | 多选时是否折叠标签 | `boolean` | `false` |
| `collapseTagsTooltip` | 多选折叠标签时是否悬浮显示全部标签 | `boolean` | `false` |
| `remoteReserveKeyword` | 多选模式下选中选项后是否保留当前搜索关键词 | `boolean` | `true` |
| `loadOnOpen` | 首次展开下拉框时若列表为空是否自动加载第 1 页 | `boolean` | `true` |
| `preload` | 组件挂载后是否立即预加载第 1 页 | `boolean` | `false` |
| `initialOptions` | 初始回显选项数组（用于跨页编辑回显） | `Array<Object>` | `[]` |

### Events

| 事件名 | 说明 | 回调参数 |
| --- | --- | --- |
| `update:modelValue` | 选中值变化时触发 | `(value: string \| number \| Array \| null)` |
| `change` | 选中项改变时触发，附带完整选项对象 | `(value, selectedObjects)` |
| `clear` | 点击清空按钮时触发 | — |
| `visible-change` | 下拉框展开或收起时触发 | `(visible: boolean)` |
| `request-log` | 异步请求生命周期事件（可用于调试或埋点） | `({ timestamp, type, keyword, page, ... })` |

### Slots

| 插槽名 | 说明 | 作用域参数 |
| --- | --- | --- |
| `option` | 自定义下拉选项行内容 | `{ item }` |

### Expose 方法与引用

通过 `ref` 获取组件实例后可调用以下成员：

| 名称 | 说明 | 类型 |
| --- | --- | --- |
| `refresh()` | 重置搜索词与页码并重新加载第 1 页 | `() => Promise<void>` |
| `selectRef` | 内部 `el-select-v2` 组件实例引用 | `Ref<SelectV2Instance>` |

---

## 四、目录结构与本地运行

```text
vue3-paginated-select/
├── index.html
├── package.json
├── vite.config.js
├── README.md                      # 组件使用与前后端对接文档
└── src/
    ├── main.js
    ├── style.css
    ├── App.vue                    # 多场景演示页面（含 10w+ 虚拟滚动压测）
    ├── api/
    │   └── mockUsers.js           # 模拟分页异步查询接口
    └── components/
        └── PaginatedSelect.vue    # 核心虚拟滚动分页异步选择框组件
```

```bash
npm install
npm run dev
```
