# Contributing Guidelines

Thank you for your interest in contributing to Cross-Desktop TTS! This document provides guidelines for contributing to the project.

## Development Process

### 1. Setting Up Development Environment

1. **Fork the repository** to your GitHub account
2. **Clone your fork** locally:
   ```bash
   git clone https://github.com/your-username/cross-tts.git
   cd cross-tts
   ```
3. **Set up the development environment**:
   ```bash
   npm install
   npm run setup:dev
   ```

### 2. Branch Naming Convention

Use the following branch naming conventions:

- `feature/feature-name` - for new features
- `bugfix/issue-description` - for bug fixes
- `refactor/component-name` - for refactoring
- `docs/documentation-topic` - for documentation updates
- `test/test-description` - for test additions

### 3. Code Standards

#### TypeScript Guidelines
- Use strict TypeScript configuration
- Prefer interfaces over types for object definitions
- Use discriminated unions for error handling
- Follow the existing code style and patterns

#### Component Architecture
- Follow the component specifications in `docs/components/`
- Implement provider adapters using the `IProvider` interface
- Use the streaming pipeline for audio playback
- Handle errors using the structured error taxonomy

### 4. Testing Requirements

- **Unit tests** must cover all new functionality
- **Integration tests** for provider adapters
- **E2E tests** for critical user flows
- Minimum test coverage: 80%

### 5. Documentation Requirements

- Update component documentation for any new components
- Update API documentation for any new interfaces
- Add implementation guides for complex features
- Update README if user-facing changes are made

## Pull Request Process

### 1. Before Submitting PR

1. **Run all tests**:
   ```bash
   npm run test
   npm run test:e2e
   ```

2. **Run linting**:
   ```bash
   npm run lint
   ```

3. **Check TypeScript compilation**:
   ```bash
   npm run build
   ```

4. **Update documentation** as needed

### 2. PR Template

Use the following template for your pull request:

```markdown
## Description
[Brief description of changes]

## Related Issues
[Link to related issues]

## Changes Made
- [List of changes]
- [Another change]

## Testing
- [Testing approach]
- [Test results]

## Screenshots (if applicable)
[Screenshots of UI changes]

## Checklist
- [ ] Tests added/updated
- [ ] Documentation updated
- [ ] Linting passed
- [ ] TypeScript compilation successful
- [ ] Code follows project standards
```

### 3. Review Process

1. **Self-review** your code before submitting
2. **Address feedback** from maintainers
3. **Update PR** based on review comments
4. **PR will be merged** once approved

## Commit Guidelines

### Commit Message Format

Use conventional commit format:

```
type(scope): description

[optional body]

[optional footer]
```

Types:
- `feat` - new feature
- `fix` - bug fix
- `docs` - documentation
- `style` - formatting
- `refactor` - code restructuring
- `test` - adding tests
- `chore` - maintenance

Examples:
- `feat(providers): add ElevenLabs streaming support`
- `fix(renderer): resolve audio playback issue`
- `docs(components): update playback controller documentation`

## Code of Conduct

- Be respectful and professional
- Use inclusive language
- Accept constructive criticism
- Focus on what is best for the community
- Show appreciation for contributions

## Getting Help

- Check existing documentation in `docs/`
- Ask questions in GitHub issues
- Join our community chat (if available)
- Review similar implementations in the codebase

## Recognition

Contributors will be recognized in:
- README.md contributors section
- Release notes
- GitHub contributors graph

Thank you for contributing to Cross-Desktop TTS! 🎉
