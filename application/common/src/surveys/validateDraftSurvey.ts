import { SurveyStep } from '../../types/survey'
import {
  STEP_TITLE_RULE,
  STEP_DESCRIPTION_RULE,
  SURVEY_ELEMENT_OPTIONAL_RULE,
  SURVEY_ELEMENT_REQUIRED_RULE,
  URL_REQUIRED_RULE,
} from '../validation'

const checkInvalid = (inputValue: string | undefined, rule: any) => {
  if (rule.required && !inputValue) return true
  if (inputValue && rule.pattern && !rule.pattern.value.test(inputValue)) return true
  return false
}

export const getInvalidSurveyStepIndices = (surveyData: SurveyStep[]): number[] => {
  return surveyData.reduce((invalidIndicies: number[], step, index) => {
    const stepLevelInvalid =
      checkInvalid(step.title, STEP_TITLE_RULE) || checkInvalid(step.text, STEP_DESCRIPTION_RULE)
    if (stepLevelInvalid) {
      invalidIndicies.push(index)
      return invalidIndicies
    }
    //.some() stops checking and returns true when a condition matches
    const hasInvalidElement = step.elements.some(({ type, data }) => {
      switch (type) {
        case 'subheading':
          return checkInvalid(data.text, SURVEY_ELEMENT_REQUIRED_RULE)
        case 'video':
          return checkInvalid(data.link, URL_REQUIRED_RULE)
        case 'question-checkbox':
          return (
            checkInvalid(data.text, SURVEY_ELEMENT_REQUIRED_RULE) ||
            checkInvalid(data.tooltip, SURVEY_ELEMENT_OPTIONAL_RULE)
          )
        case 'question-choices':
          return (
            checkInvalid(data.text, SURVEY_ELEMENT_REQUIRED_RULE) ||
            checkInvalid(data.tooltip, SURVEY_ELEMENT_OPTIONAL_RULE) ||
            data.choices?.some((choice: string) =>
              checkInvalid(choice, SURVEY_ELEMENT_REQUIRED_RULE),
            )
          )
        default:
          return false
      }
    })
    if (hasInvalidElement) {
      invalidIndicies.push(index)
    }
    return invalidIndicies
  }, [])
}
