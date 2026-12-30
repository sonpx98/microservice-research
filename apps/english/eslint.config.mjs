import nextVitals from 'eslint-config-next/core-web-vitals';

const config = [
  { ignores: ['.next/**', 'node_modules/**'] },
  ...nextVitals,
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/components/select.tsx'],
    rules: {
      'no-restricted-syntax': ['error', { selector: "JSXOpeningElement[name.name='select']", message: 'Use components/select, which places the chevron.' }],
    },
  },
];

export default config;
