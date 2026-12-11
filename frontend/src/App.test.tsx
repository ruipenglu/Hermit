import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { MappingDraft, PublicMapping, PublicState } from './api'

const fake = vi.hoisted(() => ({
  state: null as unknown as PublicState,
  api: {
    version: vi.fn(), status: vi.fn(), nodes: vi.fn(), doctor: vi.fn(), saveMapping: vi.fn(), deleteMapping: vi.fn(),
    setEnabled: vi.fn(), testMapping: vi.fn(), recover: vi.fn(), copyText: vi.fn(),
  },
}))
vi.mock('./api', () => ({ api: fake.api, inWails: false }))

import App from './App'

const mapping = (m: Partial<PublicMapping> & { id: string; port: number }): PublicMapping =>
  ({ source: 'active-profile', target: 'Node A', enabled: true, hasCredential: false, ...m })

function backend(overrides: Partial<PublicState> = {}) {
  fake.state = {
    enabled: true, revision: 3, appliedRevision: 3, history: [], recoveryRequired: false, status: 'applied', errors: [],
    mappings: [mapping({ id: 'a', port: 18080 }), mapping({ id: 'b', port: 18081, target: 'Node B' })],
    ...overrides,
  }
  const api = fake.api
  api.status.mockImplementation(async () => fake.state)
  api.nodes.mockResolvedValue([{ name: 'Node A', type: 'vless' }, { name: 'Node B', type: 'trojan' }])
  api.saveMapping.mockImplementation(async (draft: MappingDraft) => {
    const saved = mapping({ id: draft.id || 'new-id', port: draft.port, source: draft.source, target: draft.target, enabled: draft.enabled })
    fake.state = { ...fake.state, mappings: (fake.state.mappings ?? []).filter((m) => m.id !== saved.id).concat(saved) }
    return { state: fake.state, mapping: saved }
  })
  api.deleteMapping.mockImplementation(async (id: string) => {
    fake.state = { ...fake.state, mappings: (fake.state.mappings ?? []).filter((m) => m.id !== id) }
    return fake.state
  })
  api.setEnabled.mockImplementation(async () => fake.state)
  api.recover.mockResolvedValue({ status: 'recovered' })
  api.testMapping.mockResolvedValue({ status: 'verified' })
  api.copyText.mockResolvedValue(undefined)
}

beforeEach(() => {
  for (const fn of Object.values(fake.api)) fn.mockReset()
  backend()
})

const loaded = () => screen.findByRole('heading', { name: '映射详情' })
const portInput = () => screen.getByLabelText('本地端口') as HTMLInputElement
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

it('blocks a duplicate port and saves a distinct port with the mapping draft payload', async () => {
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.clear(portInput())
  await user.type(portInput(), '18081')
  expect(screen.getByText('这个端口已被其他映射使用')).toBeTruthy()
  expect(button('保存').disabled).toBe(true)
  await user.clear(portInput())
  await user.type(portInput(), '18082')
  await user.click(button('保存'))
  expect(fake.api.saveMapping).toHaveBeenCalledWith({ id: 'a', port: 18082, source: 'active-profile', target: 'Node A', uri: '', enabled: true })
  expect(await screen.findByText('已保存并应用')).toBeTruthy()
})

it('keeps a stored share link without echoing it', async () => {
  backend({ mappings: [mapping({ id: 'a', port: 18080 }), mapping({ id: 'm', port: 18090, source: 'manual-uri', target: 'secret-node', hasCredential: true })] })
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.click(screen.getByText('分享链接节点'))
  const uri = screen.getByLabelText('分享链接') as HTMLTextAreaElement
  expect(uri.value).toBe('')
  expect(uri.placeholder).toBe('留空则保留已保存的链接')
  await user.click(screen.getByRole('switch', { name: '启用此映射' }))
  await user.click(button('保存'))
  expect(fake.api.saveMapping).toHaveBeenCalledWith({ id: 'm', port: 18090, source: 'manual-uri', target: '', uri: '', enabled: false })
})

it('requires saving before testing, then tests the saved mapping', async () => {
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.clear(portInput())
  await user.type(portInput(), '18085')
  expect(button('测试').disabled).toBe(true)
  expect(screen.getByText('保存后才能测试')).toBeTruthy()
  expect(screen.queryByRole('button', { name: '保存并测试' })).toBeNull()
  await user.click(button('保存'))
  await waitFor(() => expect(button('测试').disabled).toBe(false))
  expect(screen.queryByText('保存后才能测试')).toBeNull()
  await user.click(button('测试'))
  expect(fake.api.testMapping).toHaveBeenCalledWith('a')
})

it('explains why a paused mapping or a disabled master switch cannot be tested', async () => {
  backend({ mappings: [mapping({ id: 'a', port: 18080, enabled: false })] })
  const view = render(<App />)
  await loaded()
  expect(button('测试').disabled).toBe(true)
  expect(screen.getByText('映射已停用')).toBeTruthy()
  view.unmount()

  backend({ enabled: false, status: 'disabled', appliedRevision: null })
  render(<App />)
  await loaded()
  expect(button('测试').disabled).toBe(true)
  expect(screen.getByText('总开关已关闭', { selector: '.aside' })).toBeTruthy()
})

it('defaults a new mapping to the first free port from 18080', async () => {
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.click(button('新增映射'))
  expect(screen.getByRole('heading', { name: '新增映射' })).toBeTruthy()
  expect(portInput().value).toBe('18082')
  expect(button('创建').disabled).toBe(true)
})

it('asks before deleting a mapping', async () => {
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.click(button('删除映射…'))
  const sheet = screen.getByRole('alertdialog')
  expect(within(sheet).getByText('删除端口 18080 的映射？')).toBeTruthy()
  expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: '取消' }))
  await user.click(within(sheet).getByRole('button', { name: '取消' }))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(fake.api.deleteMapping).not.toHaveBeenCalled()

  await user.click(button('删除映射'))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '删除' }))
  expect(fake.api.deleteMapping).toHaveBeenCalledWith('a')
  expect(await screen.findByText('映射已删除')).toBeTruthy()
  expect(portInput().value).toBe('18081')
})

it('copies SOCKS5 and HTTP addresses', async () => {
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  await user.click(screen.getByText('socks5://127.0.0.1:18080'))
  expect(fake.api.copyText).toHaveBeenCalledWith('socks5://127.0.0.1:18080')
  expect(await screen.findByText('已复制')).toBeTruthy()
  await user.click(screen.getByText('http://127.0.0.1:18080'))
  expect(fake.api.copyText).toHaveBeenCalledWith('http://127.0.0.1:18080')
})

it('applies pending changes from the banner', async () => {
  backend({ status: 'saved-pending-apply', revision: 4 })
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  expect(screen.getByRole('alert').textContent).toContain('更改已保存，应用后端口才会更新。')
  expect(screen.getByText('应用更改后才能测试')).toBeTruthy()
  await user.click(button('应用更改'))
  expect(fake.api.setEnabled).toHaveBeenCalledWith(true)
})

it('recovers an interrupted operation from the banner', async () => {
  backend({ status: 'recovery-required', recoveryRequired: true })
  const user = userEvent.setup()
  render(<App />)
  await loaded()
  expect((screen.getByRole('switch', { name: '端口映射总开关' }) as HTMLButtonElement).disabled).toBe(true)
  await user.click(button('恢复'))
  expect(fake.api.recover).toHaveBeenCalledOnce()
  expect(await screen.findByText('已恢复到变更前的状态')).toBeTruthy()
})
