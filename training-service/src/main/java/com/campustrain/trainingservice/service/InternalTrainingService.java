package com.campustrain.trainingservice.service;

import com.campustrain.trainingservice.vo.TrainingTitleVO;
import java.util.List;

public interface InternalTrainingService {
    boolean incrementEnrollmentCount(Long trainingId);
    boolean decrementEnrollmentCount(Long trainingId);
    boolean restoreEnrollmentCount(Long trainingId);
    List<TrainingTitleVO> getTrainingTitles(List<Long> trainingIds);
}
