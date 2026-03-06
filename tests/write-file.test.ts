import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { writeFileTool, editFileTool } from '../src/tools/write-file';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-write-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('writeFileTool', () => {
  it('creates a new file', async () => {
    const filePath = path.join(tmpDir, 'new.txt');
    const result = await writeFileTool.execute({ path: filePath, content: 'hello\nworld' });
    expect(result).toContain('Successfully wrote 2 lines');
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('hello\nworld');
  });

  it('overwrites an existing file', async () => {
    const filePath = path.join(tmpDir, 'existing.txt');
    fs.writeFileSync(filePath, 'old content');
    await writeFileTool.execute({ path: filePath, content: 'new content' });
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('new content');
  });

  it('creates parent directories if needed', async () => {
    const filePath = path.join(tmpDir, 'sub', 'dir', 'file.txt');
    await writeFileTool.execute({ path: filePath, content: 'data' });
    expect(fs.existsSync(filePath)).toBe(true);
  });
});

describe('editFileTool', () => {
  it('replaces a string in a file', async () => {
    const filePath = path.join(tmpDir, 'edit.txt');
    fs.writeFileSync(filePath, 'hello world');
    const result = await editFileTool.execute({
      path: filePath,
      old_string: 'world',
      new_string: 'ncc',
    });
    expect(result).toContain('Successfully edited');
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('hello ncc');
  });

  it('returns error when old_string not found', async () => {
    const filePath = path.join(tmpDir, 'edit.txt');
    fs.writeFileSync(filePath, 'hello world');
    const result = await editFileTool.execute({
      path: filePath,
      old_string: 'nothere',
      new_string: 'replacement',
    });
    expect(result).toContain('Error: old_string not found');
  });

  it('replaces only first occurrence by default', async () => {
    const filePath = path.join(tmpDir, 'edit.txt');
    fs.writeFileSync(filePath, 'aa bb aa');
    await editFileTool.execute({ path: filePath, old_string: 'aa', new_string: 'XX' });
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('XX bb aa');
  });

  it('replaces all occurrences when replace_all=true', async () => {
    const filePath = path.join(tmpDir, 'edit.txt');
    fs.writeFileSync(filePath, 'aa bb aa');
    await editFileTool.execute({ path: filePath, old_string: 'aa', new_string: 'XX', replace_all: true });
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('XX bb XX');
  });

  it('returns error for missing file', async () => {
    const result = await editFileTool.execute({
      path: path.join(tmpDir, 'nope.txt'),
      old_string: 'x',
      new_string: 'y',
    });
    expect(result).toContain('Error: File not found');
  });
});
