//! Concise module-level summary describing responsibilities and invariants.

use std::fmt;

/// Domain-specific wrapper preventing primitive obsession.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ResourceId(u64);

impl ResourceId {
    /// Creates a validated non-zero [`ResourceId`].
    #[must_use]
    pub const fn new(raw: u64) -> Option<Self> {
        if raw == 0 {
            None
        } else {
            Some(Self(raw))
        }
    }
}

/// Explicit state/mode enum replacing ambiguous boolean flags.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SyncMode {
    Immediate,
    Deferred,
}

/// Structured library error type.
#[derive(Debug, PartialEq, Eq)]
pub enum ModuleError {
    InvalidId,
    NotFound(ResourceId),
}

impl fmt::Display for ModuleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidId => write!(f, "resource id must be non-zero"),
            Self::NotFound(id) => write!(f, "resource {} not found", id.0),
        }
    }
}

impl std::error::Error for ModuleError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_zero_id() {
        assert_eq!(ResourceId::new(0), None);
        assert!(ResourceId::new(42).is_some());
    }
}
