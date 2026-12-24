// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { renderDocument } from '../src/lib/renderDocument';

const render = (content) => {
  const el = document.createElement('div');
  el.innerHTML = renderDocument(content);
  return el;
};

describe('renderDocument blocks active content', () => {
  test.each([
    ['image error handler', '<img src=x onerror="alert(1)">'],
    ['script tag', '<script>alert(1)</script>'],
    ['svg onload', '<svg onload="alert(1)"></svg>'],
    ['iframe', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ['event handler on allowed tag', '<p onclick="alert(1)">hi</p>'],
    ['fake login form', '<form action="https://evil.test"><input name="password"></form>'],
  ])('%s', (_name, payload) => {
    const el = render(`before\n\n${payload}\n\nafter`);
    expect(el.querySelector('script,img,svg,iframe,form,input')).toBeNull();
    const attrs = [...el.querySelectorAll('*')].flatMap(n => n.getAttributeNames());
    expect(attrs.filter(a => a.startsWith('on'))).toEqual([]);
    expect(el.textContent).toContain('before');
    expect(el.textContent).toContain('after');
  });

  test.each(['[x](javascript:alert(1))', '<a href="java&#10;script:alert(1)">x</a>'])('script link %s', (payload) => {
    expect(render(payload).querySelector('a').hasAttribute('href')).toBe(false);
  });

  test('styles and classes that could cover the page with a fake screen', () => {
    const p = render('<p class="fixed inset-0" style="position:fixed;inset:0;text-align:center">x</p>').querySelector('p');
    expect(p.hasAttribute('class')).toBe(false);
    expect(p.style.position).toBe('');
    expect(p.style.textAlign).toBe('center');
  });
});

describe('renderDocument keeps normal formatting', () => {
  test('markdown', () => {
    const el = render('# Title\n\n**bold** and *italic*\n\n- one\n- two\n\n> quote\n\n[site](https://verova.co)');
    expect(el.querySelector('h1').textContent).toBe('Title');
    expect(el.querySelector('strong').textContent).toBe('bold');
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.querySelector('blockquote')).not.toBeNull();
    expect(el.querySelector('a').getAttribute('href')).toBe('https://verova.co');
  });

  test('editor HTML, including alignment and underline', () => {
    const html = '<h2 style="text-align: right;">Hi</h2><p><u>under</u> <s>gone</s></p>';
    const el = render(html);
    expect(el.querySelector('h2').style.textAlign).toBe('right');
    expect(el.querySelector('u').textContent).toBe('under');
    expect(el.querySelector('s').textContent).toBe('gone');
  });
});
