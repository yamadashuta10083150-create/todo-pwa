import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear() })

// Radix(Checkbox等)が使う。jsdomには無いので空実装
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
