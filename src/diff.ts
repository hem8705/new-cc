import * as fs from 'fs';
import chalk from 'chalk';

/**
 * Produce a colored unified-diff-style preview between two strings.
 * Limits output to `maxLines` lines to keep the UI clean.
 */
export function coloredDiff(oldText: string, newText: string, maxLines = 40): string {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');

  const outputLines: string[] = [];
  const maxOld = oldLines.length;
  const maxNew = newLines.length;
  let i = 0;
  let j = 0;

  while (i < maxOld || j < maxNew) {
    if (outputLines.length >= maxLines) {
      const remaining = Math.max(maxOld - i, maxNew - j);
      if (remaining > 0) {
        outputLines.push(chalk.dim(`  ... (${remaining} more line(s))`));
      }
      break;
    }

    if (i < maxOld && j < maxNew && oldLines[i] === newLines[j]) {
      outputLines.push(chalk.dim(`  ${oldLines[i]}`));
      i++;
      j++;
    } else if (j < maxNew && (i >= maxOld || oldLines[i] !== newLines[j])) {
      outputLines.push(chalk.green(`+ ${newLines[j]}`));
      j++;
    } else {
      outputLines.push(chalk.red(`- ${oldLines[i]}`));
      i++;
    }
  }

  return outputLines.join('\n');
}

/**
 * Generate a diff preview for write_file / edit_file tool calls.
 * Returns a formatted string ready to print, or null if not applicable.
 */
export function getDiffPreview(toolName: string, input: Record<string, unknown>): string | null {
  if (toolName === 'write_file') {
    const filePath = String(input.path ?? '');
    const newContent = String(input.content ?? '');
    let oldContent = '';
    try {
      const resolved = require('path').resolve(filePath);
      if (fs.existsSync(resolved)) {
        oldContent = fs.readFileSync(resolved, 'utf-8');
      }
    } catch {
      // ignore
    }
    if (!oldContent && !newContent) return null;
    const diff = coloredDiff(oldContent, newContent);
    return `\n${chalk.bold('  Diff preview:')}\n${diff}`;
  }

  if (toolName === 'edit_file') {
    const oldStr = String(input.old_string ?? '');
    const newStr = String(input.new_string ?? '');
    const diff = coloredDiff(oldStr, newStr);
    return `\n${chalk.bold('  Change preview:')}\n${diff}`;
  }

  return null;
}
