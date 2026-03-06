import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// We test the tool execute functions directly
import { deleteFileTool, moveFileTool, copyFileTool, createDirectoryTool } from '../src/tools/file-ops';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('createDirectoryTool', () => {
  it('creates a new directory', async () => {
    const dirPath = path.join(tmpDir, 'newdir');
    const result = await createDirectoryTool.execute({ path: dirPath });
    expect(result).toContain('Successfully created directory');
    expect(fs.existsSync(dirPath)).toBe(true);
  });

  it('creates nested directories', async () => {
    const dirPath = path.join(tmpDir, 'a', 'b', 'c');
    const result = await createDirectoryTool.execute({ path: dirPath });
    expect(result).toContain('Successfully created directory');
    expect(fs.existsSync(dirPath)).toBe(true);
  });

  it('returns message if directory already exists', async () => {
    fs.mkdirSync(path.join(tmpDir, 'existing'));
    const result = await createDirectoryTool.execute({ path: path.join(tmpDir, 'existing') });
    expect(result).toContain('already exists');
  });
});

describe('deleteFileTool', () => {
  it('deletes an existing file', async () => {
    const filePath = path.join(tmpDir, 'test.txt');
    fs.writeFileSync(filePath, 'hello');
    const result = await deleteFileTool.execute({ path: filePath });
    expect(result).toContain('Successfully deleted file');
    expect(fs.existsSync(filePath)).toBe(false);
  });

  it('returns error for missing file', async () => {
    const result = await deleteFileTool.execute({ path: path.join(tmpDir, 'nope.txt') });
    expect(result).toContain('Error: Path not found');
  });

  it('deletes an empty directory', async () => {
    const dirPath = path.join(tmpDir, 'emptydir');
    fs.mkdirSync(dirPath);
    const result = await deleteFileTool.execute({ path: dirPath });
    expect(result).toContain('Successfully deleted directory');
    expect(fs.existsSync(dirPath)).toBe(false);
  });
});

describe('moveFileTool', () => {
  it('moves a file to a new location', async () => {
    const src = path.join(tmpDir, 'source.txt');
    const dest = path.join(tmpDir, 'dest.txt');
    fs.writeFileSync(src, 'content');
    const result = await moveFileTool.execute({ source: src, destination: dest });
    expect(result).toContain('Successfully moved');
    expect(fs.existsSync(src)).toBe(false);
    expect(fs.existsSync(dest)).toBe(true);
    expect(fs.readFileSync(dest, 'utf-8')).toBe('content');
  });

  it('returns error for missing source', async () => {
    const result = await moveFileTool.execute({
      source: path.join(tmpDir, 'nope.txt'),
      destination: path.join(tmpDir, 'dest.txt'),
    });
    expect(result).toContain('Error: Source path not found');
  });

  it('creates destination parent directories', async () => {
    const src = path.join(tmpDir, 'source.txt');
    const dest = path.join(tmpDir, 'subdir', 'dest.txt');
    fs.writeFileSync(src, 'data');
    await moveFileTool.execute({ source: src, destination: dest });
    expect(fs.existsSync(dest)).toBe(true);
  });
});

describe('copyFileTool', () => {
  it('copies a file', async () => {
    const src = path.join(tmpDir, 'original.txt');
    const dest = path.join(tmpDir, 'copy.txt');
    fs.writeFileSync(src, 'original content');
    const result = await copyFileTool.execute({ source: src, destination: dest });
    expect(result).toContain('Successfully copied');
    expect(fs.existsSync(src)).toBe(true);
    expect(fs.existsSync(dest)).toBe(true);
    expect(fs.readFileSync(dest, 'utf-8')).toBe('original content');
  });

  it('returns error for missing source', async () => {
    const result = await copyFileTool.execute({
      source: path.join(tmpDir, 'nope.txt'),
      destination: path.join(tmpDir, 'dest.txt'),
    });
    expect(result).toContain('Error: Source file not found');
  });

  it('returns error when source is a directory', async () => {
    const src = path.join(tmpDir, 'adir');
    fs.mkdirSync(src);
    const result = await copyFileTool.execute({ source: src, destination: path.join(tmpDir, 'dest') });
    expect(result).toContain('Error: Source is a directory');
  });
});
